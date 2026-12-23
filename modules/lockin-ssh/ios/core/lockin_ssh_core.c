#include "lockin_ssh_core.h"

#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <netdb.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <poll.h>
#include <pthread.h>
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <time.h>
#include <unistd.h>

#include "libssh2.h"
#include "libssh2_sftp.h"

/*
 * Threading model
 *
 * libssh2 allows one thread at a time per session, and keeps per-session state
 * for calls that return EAGAIN. Three locks cover that:
 *   io       held around every libssh2 call. FIFO, so a busy upload cannot
 *            starve a shell. Packets are always sent whole while it is held
 *            (see send_packet), because libssh2 can return success with a
 *            packet half sent, and a second sender would then corrupt the
 *            stream.
 *   open_mu  held while a channel or an SFTP session is being opened (that
 *            state lives on the session, not on the channel).
 *   sftp_mu  held for one whole operation on the shared SFTP session.
 *            Transfers open their own SFTP session and do not need it.
 * Order: sftp_mu or open_mu first, then io.
 */

#define OP_TIMEOUT_MS 20000
#define STALL_MS 20000

typedef struct {
  pthread_mutex_t mu;
  pthread_cond_t cv;
  unsigned long next, serving;
} fair_lock;

static void fl_lock(fair_lock *l) {
  pthread_mutex_lock(&l->mu);
  unsigned long t = l->next++;
  while (t != l->serving) pthread_cond_wait(&l->cv, &l->mu);
  pthread_mutex_unlock(&l->mu);
}

static void fl_unlock(fair_lock *l) {
  pthread_mutex_lock(&l->mu);
  l->serving++;
  pthread_cond_broadcast(&l->cv);
  pthread_mutex_unlock(&l->mu);
}

typedef struct forward {
  lk_session *s;
  int listen_fd, local_port, remote_port;
  atomic_int stop;
  struct forward *next;
} forward;

struct lk_session {
  int fd;
  LIBSSH2_SESSION *ssh;
  LIBSSH2_SFTP *sftp;
  char home[1024];
  atomic_int dead;
  fair_lock io;
  pthread_mutex_t open_mu, sftp_mu;
  /* Detached tunnel threads still running, and the active listeners. */
  pthread_mutex_t threads_mu;
  pthread_cond_t threads_cv;
  int threads;
  forward *forwards;
};

struct lk_shell {
  lk_session *s;
  LIBSSH2_CHANNEL *ch;
  lk_shell_cb cb;
  void *ctx;
  pthread_t thread;
  pthread_mutex_t write_mu;
  atomic_int stop, closed;
};

static int64_t now_ms(void) {
  struct timespec ts;
  clock_gettime(CLOCK_MONOTONIC, &ts);
  return (int64_t)ts.tv_sec * 1000 + ts.tv_nsec / 1000000;
}

static void set_err(char *err, const char *msg) {
  if (err) snprintf(err, LK_ERR_SIZE, "%s", msg);
}

static void ssh_err(lk_session *s, char *err, const char *fallback) {
  if (!err) return;
  if (atomic_load(&s->dead)) {
    set_err(err, "SESSION_DISCONNECTED");
    return;
  }
  char *msg = NULL;
  int len = 0;
  libssh2_session_last_error(s->ssh, &msg, &len, 0);
  if (msg && len > 0) snprintf(err, LK_ERR_SIZE, "%s: %.*s", fallback, len, msg);
  else set_err(err, fallback);
}

static void sftp_err(lk_session *s, LIBSSH2_SFTP *sftp, char *err, const char *what) {
  if (!err) return;
  if (atomic_load(&s->dead) || !sftp || libssh2_session_last_errno(s->ssh) != LIBSSH2_ERROR_SFTP_PROTOCOL) {
    ssh_err(s, err, what);
    return;
  }
  const char *why;
  switch (libssh2_sftp_last_error(sftp)) {
    case LIBSSH2_FX_NO_SUCH_FILE: why = "no such file or folder"; break;
    case LIBSSH2_FX_PERMISSION_DENIED: why = "permission denied"; break;
    case LIBSSH2_FX_FILE_ALREADY_EXISTS: why = "already exists"; break;
    case LIBSSH2_FX_NO_SPACE_ON_FILESYSTEM: why = "the disk is full"; break;
    case LIBSSH2_FX_OP_UNSUPPORTED: why = "not supported by the server"; break;
    default: why = "the server refused"; break;
  }
  snprintf(err, LK_ERR_SIZE, "%s: %s", what, why);
}

static void kill_session(lk_session *s) {
  if (!atomic_exchange(&s->dead, 1)) shutdown(s->fd, SHUT_RDWR);
}

/* libssh2 send callback: waits until the whole buffer is on its way. */
static ssize_t send_packet(libssh2_socket_t fd, const void *data, size_t len, int flags, void **abstract) {
  lk_session *s = *abstract;
  size_t off = 0;
  int64_t until = now_ms() + STALL_MS;
#ifdef MSG_NOSIGNAL
  flags |= MSG_NOSIGNAL;
#endif
  while (off < len) {
    ssize_t n = send(fd, (const char *)data + off, len - off, flags);
    if (n > 0) {
      off += (size_t)n;
      until = now_ms() + STALL_MS;
    } else if (n < 0 && errno == EINTR) {
      continue;
    } else if (n < 0 && (errno == EAGAIN || errno == EWOULDBLOCK)) {
      struct pollfd p = {fd, POLLOUT, 0};
      poll(&p, 1, 200);
      if (atomic_load(&s->dead) || now_ms() > until) return -ETIMEDOUT;
    } else {
      return -(errno ? errno : EPIPE);
    }
  }
  return (ssize_t)len;
}

static int is_socket_error(long rc) {
  return rc == LIBSSH2_ERROR_SOCKET_SEND || rc == LIBSSH2_ERROR_SOCKET_RECV || rc == LIBSSH2_ERROR_SOCKET_DISCONNECT ||
         rc == LIBSSH2_ERROR_SOCKET_TIMEOUT || rc == LIBSSH2_ERROR_DECRYPT || rc == LIBSSH2_ERROR_INVALID_MAC;
}

/*
 * Called with io held after EAGAIN; io is held again on return.
 * Returns 0 to retry, LK_FAIL when the session died or the deadline passed.
 */
static int wait_io(lk_session *s, int64_t deadline, int idle_ms) {
  if (atomic_load(&s->dead)) return LK_FAIL;
  fl_unlock(&s->io);
  struct pollfd p = {s->fd, POLLIN, 0};
  poll(&p, 1, idle_ms);
  fl_lock(&s->io);
  if (atomic_load(&s->dead)) return LK_FAIL;
  if (deadline && now_ms() > deadline) return LK_FAIL;
  return 0;
}

/* Runs an int-returning libssh2 call to completion. io must be held. */
#define RUN(rc, call, deadline)                                  \
  do {                                                           \
    int64_t until_ = (deadline);                                 \
    while (((rc) = (call)) == LIBSSH2_ERROR_EAGAIN) {            \
      if (wait_io(s, until_, 10)) {                              \
        (rc) = LIBSSH2_ERROR_TIMEOUT;                            \
        break;                                                   \
      }                                                          \
    }                                                            \
    if (is_socket_error(rc)) kill_session(s);                    \
  } while (0)

/* Same for calls that return a pointer. */
#define RUN_PTR(ptr, call, deadline)                                          \
  do {                                                                        \
    int64_t until_ = (deadline);                                              \
    while (!((ptr) = (call))) {                                               \
      int e_ = libssh2_session_last_errno(s->ssh);                            \
      if (e_ != LIBSSH2_ERROR_EAGAIN) {                                       \
        if (is_socket_error(e_)) kill_session(s);                             \
        break;                                                                \
      }                                                                       \
      if (wait_io(s, until_, 10)) break;                                      \
    }                                                                         \
  } while (0)

static int64_t op_deadline(void) { return now_ms() + OP_TIMEOUT_MS; }

/* ---------- connect ---------- */

static int tcp_connect(const char *host, int port, int64_t deadline, char *err) {
  struct addrinfo hints, *res = NULL, *ai;
  char service[16];
  memset(&hints, 0, sizeof hints);
  hints.ai_family = AF_UNSPEC;
  hints.ai_socktype = SOCK_STREAM;
  snprintf(service, sizeof service, "%d", port);
  int rc = getaddrinfo(host, service, &hints, &res);
  if (rc) {
    snprintf(err, LK_ERR_SIZE, "Could not find %s: %s", host, gai_strerror(rc));
    return -1;
  }
  int fd = -1, last = ETIMEDOUT;
  for (ai = res; ai; ai = ai->ai_next) {
    fd = socket(ai->ai_family, ai->ai_socktype, ai->ai_protocol);
    if (fd < 0) {
      last = errno;
      continue;
    }
    int one = 1;
    setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &one, sizeof one);
    setsockopt(fd, SOL_SOCKET, SO_KEEPALIVE, &one, sizeof one);
#ifdef SO_NOSIGPIPE
    setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &one, sizeof one);
#endif
    fcntl(fd, F_SETFL, fcntl(fd, F_GETFL, 0) | O_NONBLOCK);
    if (connect(fd, ai->ai_addr, ai->ai_addrlen) == 0) break;
    last = errno;
    if (last == EINPROGRESS) {
      /* Leave time for the next address when there is one. */
      int64_t left = deadline - now_ms();
      if (ai->ai_next && left > 5000) left = 5000;
      struct pollfd p = {fd, POLLOUT, 0};
      if (left > 0 && poll(&p, 1, (int)left) > 0) {
        socklen_t len = sizeof last;
        getsockopt(fd, SOL_SOCKET, SO_ERROR, &last, &len);
        if (!last) break;
      } else {
        last = ETIMEDOUT;
      }
    }
    close(fd);
    fd = -1;
  }
  freeaddrinfo(res);
  if (fd < 0) snprintf(err, LK_ERR_SIZE, "Could not reach %s:%d: %s", host, port, strerror(last));
  return fd;
}

static void kbd_empty(const char *name, int name_len, const char *instruction, int instruction_len, int num_prompts,
                      const LIBSSH2_USERAUTH_KBDINT_PROMPT *prompts, LIBSSH2_USERAUTH_KBDINT_RESPONSE *responses,
                      void **abstract) {
  (void)name, (void)name_len, (void)instruction, (void)instruction_len, (void)prompts, (void)abstract;
  for (int i = 0; i < num_prompts; i++) {
    responses[i].text = calloc(1, 1);
    responses[i].length = 0;
  }
}

static int authenticate(lk_session *s, const char *user, int64_t deadline, char *err) {
  char *list = NULL, methods[256] = "";
  int rc = 0;
  /* The list request is a "none" login. It succeeds on passwordless hosts. */
  RUN_PTR(list, libssh2_userauth_list(s->ssh, user, (unsigned int)strlen(user)), deadline);
  if (libssh2_userauth_authenticated(s->ssh)) return 0;
  if (!list) {
    ssh_err(s, err, "The server closed the login");
    return LK_FAIL;
  }
  snprintf(methods, sizeof methods, "%s", list);
  if (strstr(methods, "keyboard-interactive")) {
    RUN(rc, libssh2_userauth_keyboard_interactive(s->ssh, user, kbd_empty), deadline);
    if (libssh2_userauth_authenticated(s->ssh)) return 0;
  }
  if (strstr(methods, "password")) {
    RUN(rc, libssh2_userauth_password(s->ssh, user, ""), deadline);
    if (libssh2_userauth_authenticated(s->ssh)) return 0;
  }
  if (atomic_load(&s->dead)) set_err(err, "The server closed the login");
  else snprintf(err, LK_ERR_SIZE, "%s needs a password or a key. Lock in only signs in to passwordless hosts.", user);
  return LK_FAIL;
}

static LIBSSH2_SFTP *open_sftp(lk_session *s, int64_t deadline, char *err) {
  LIBSSH2_SFTP *sftp;
  pthread_mutex_lock(&s->open_mu);
  fl_lock(&s->io);
  RUN_PTR(sftp, libssh2_sftp_init(s->ssh), deadline);
  if (!sftp) {
    /* An abandoned open leaves state behind that breaks the next one. */
    if (libssh2_session_last_errno(s->ssh) == LIBSSH2_ERROR_EAGAIN) kill_session(s);
    ssh_err(s, err, "Could not open SFTP");
  }
  fl_unlock(&s->io);
  pthread_mutex_unlock(&s->open_mu);
  return sftp;
}

static void close_sftp(lk_session *s, LIBSSH2_SFTP *sftp) {
  int rc;
  (void)rc;
  fl_lock(&s->io);
  RUN(rc, libssh2_sftp_shutdown(sftp), now_ms() + 5000);
  fl_unlock(&s->io);
}

static pthread_once_t init_once = PTHREAD_ONCE_INIT;
static void init_libssh2(void) { libssh2_init(0); }

lk_session *lk_connect(const char *host, int port, const char *user, int timeout_ms, char *err) {
  int64_t deadline = now_ms() + timeout_ms;
  int rc;
  pthread_once(&init_once, init_libssh2);
  int fd = tcp_connect(host, port, deadline, err);
  if (fd < 0) return NULL;

  lk_session *s = calloc(1, sizeof *s);
  s->fd = fd;
  pthread_mutex_init(&s->io.mu, NULL);
  pthread_cond_init(&s->io.cv, NULL);
  pthread_mutex_init(&s->open_mu, NULL);
  pthread_mutex_init(&s->sftp_mu, NULL);
  pthread_mutex_init(&s->threads_mu, NULL);
  pthread_cond_init(&s->threads_cv, NULL);
  s->ssh = libssh2_session_init_ex(NULL, NULL, NULL, s);
  libssh2_session_callback_set2(s->ssh, LIBSSH2_CALLBACK_SEND, (libssh2_cb_generic *)send_packet);
  libssh2_session_set_blocking(s->ssh, 0);

  fl_lock(&s->io);
  RUN(rc, libssh2_session_handshake(s->ssh, fd), deadline);
  if (rc) ssh_err(s, err, "SSH handshake failed");
  else rc = authenticate(s, user, deadline, err);
  fl_unlock(&s->io);

  if (!rc) {
    s->sftp = open_sftp(s, deadline, err);
    rc = s->sftp ? 0 : LK_FAIL;
  }
  if (!rc) {
    fl_lock(&s->io);
    RUN(rc, libssh2_sftp_realpath(s->sftp, ".", s->home, sizeof s->home - 1), deadline);
    fl_unlock(&s->io);
    if (rc <= 0) snprintf(s->home, sizeof s->home, "/");
    rc = 0;
  }
  if (rc) {
    lk_disconnect(s);
    lk_free(s);
    return NULL;
  }
  return s;
}

int lk_is_alive(lk_session *s) { return !atomic_load(&s->dead); }
const char *lk_home(lk_session *s) { return s->home; }

void lk_disconnect(lk_session *s) {
  if (!atomic_load(&s->dead)) {
    fl_lock(&s->io);
    /* One polite attempt, then the socket goes. */
    libssh2_session_disconnect(s->ssh, "bye");
    fl_unlock(&s->io);
  }
  kill_session(s);
  pthread_mutex_lock(&s->threads_mu);
  for (forward *f = s->forwards; f; f = f->next) atomic_store(&f->stop, 1);
  while (s->threads > 0) pthread_cond_wait(&s->threads_cv, &s->threads_mu);
  pthread_mutex_unlock(&s->threads_mu);
}

void lk_free(lk_session *s) {
  if (!s) return;
  /* The socket is shut down, so these return instead of blocking. */
  if (s->sftp) libssh2_sftp_shutdown(s->sftp);
  libssh2_session_free(s->ssh);
  close(s->fd);
  pthread_mutex_destroy(&s->io.mu);
  pthread_cond_destroy(&s->io.cv);
  pthread_mutex_destroy(&s->open_mu);
  pthread_mutex_destroy(&s->sftp_mu);
  pthread_mutex_destroy(&s->threads_mu);
  pthread_cond_destroy(&s->threads_cv);
  free(s);
}

/* ---------- SFTP ---------- */

static void sftp_begin(lk_session *s) {
  pthread_mutex_lock(&s->sftp_mu);
  fl_lock(&s->io);
}

static void sftp_end(lk_session *s, long rc) {
  /* A timed-out SFTP call cannot be resumed, so the session is done. */
  if (rc == LIBSSH2_ERROR_TIMEOUT) kill_session(s);
  fl_unlock(&s->io);
  pthread_mutex_unlock(&s->sftp_mu);
}

int lk_ping(lk_session *s, int timeout_ms, char *err) {
  char buf[1024];
  int rc;
  sftp_begin(s);
  int64_t start = now_ms();
  RUN(rc, libssh2_sftp_realpath(s->sftp, ".", buf, sizeof buf), start + timeout_ms);
  if (rc < 0 && rc != LIBSSH2_ERROR_SFTP_PROTOCOL) {
    kill_session(s);
    set_err(err, "SESSION_DISCONNECTED");
  }
  sftp_end(s, rc);
  if (rc < 0 && rc != LIBSSH2_ERROR_SFTP_PROTOCOL) return LK_FAIL;
  int64_t ms = now_ms() - start;
  return ms < 1 ? 1 : (int)ms;
}

static int close_handle(lk_session *s, LIBSSH2_SFTP_HANDLE *h) {
  int rc;
  RUN(rc, libssh2_sftp_close_handle(h), op_deadline());
  return rc;
}

/* Lists into cb. sftp_mu and io held. Fills err itself: closing the handle
 * replaces the last libssh2 error. */
static long list_locked(lk_session *s, const char *path, lk_entry_cb cb, void *ctx, char *err) {
  LIBSSH2_SFTP_HANDLE *dir;
  char name[4096];
  LIBSSH2_SFTP_ATTRIBUTES a;
  long rc;
  RUN_PTR(dir, libssh2_sftp_opendir(s->sftp, path), op_deadline());
  if (!dir) {
    int e = libssh2_session_last_errno(s->ssh);
    sftp_err(s, s->sftp, err, "Could not open the folder");
    return e == LIBSSH2_ERROR_EAGAIN ? LIBSSH2_ERROR_TIMEOUT : e ? e : LK_FAIL;
  }
  for (;;) {
    RUN(rc, libssh2_sftp_readdir(dir, name, sizeof name - 1, &a), op_deadline());
    if (rc <= 0) break;
    name[rc] = 0;
    if (!strcmp(name, ".") || !strcmp(name, "..")) continue;
    lk_entry e = {name, (a.flags & LIBSSH2_SFTP_ATTR_SIZE) ? a.filesize : 0,
                  (a.flags & LIBSSH2_SFTP_ATTR_ACMODTIME) ? a.mtime : 0,
                  (a.flags & LIBSSH2_SFTP_ATTR_PERMISSIONS) ? (uint32_t)a.permissions : 0};
    cb(ctx, &e);
  }
  if (rc < 0) sftp_err(s, s->sftp, err, "Could not open the folder");
  if (rc != LIBSSH2_ERROR_TIMEOUT) close_handle(s, dir);
  return rc;
}

int lk_list(lk_session *s, const char *path, lk_entry_cb cb, void *ctx, char *err) {
  sftp_begin(s);
  long rc = list_locked(s, path, cb, ctx, err);
  sftp_end(s, rc);
  return rc < 0 ? LK_FAIL : LK_OK;
}

static LIBSSH2_SFTP_HANDLE *open_file(lk_session *s, LIBSSH2_SFTP *sftp, const char *path, unsigned long flags) {
  LIBSSH2_SFTP_HANDLE *h;
  RUN_PTR(h, libssh2_sftp_open(sftp, path, flags, 0644), op_deadline());
  return h;
}

int lk_read_file(lk_session *s, const char *path, size_t max, char **data, size_t *len, char *err) {
  size_t cap = 65536, n = 0;
  long rc = LK_FAIL;
  char *buf = malloc(cap + 1);
  int too_big = 0;
  sftp_begin(s);
  LIBSSH2_SFTP_HANDLE *h = open_file(s, s->sftp, path, LIBSSH2_FXF_READ);
  if (h) {
    for (;;) {
      if (n == cap) buf = realloc(buf, (cap *= 2) + 1);
      RUN(rc, libssh2_sftp_read(h, buf + n, cap - n), op_deadline());
      if (rc <= 0) break;
      n += (size_t)rc;
      if (n > max) {
        too_big = 1;
        break;
      }
    }
  }
  if (too_big) set_err(err, "File exceeds the 5 MB editor limit");
  else if (rc < 0) sftp_err(s, s->sftp, err, "Could not read the file");
  if (h && rc != LIBSSH2_ERROR_TIMEOUT) close_handle(s, h);
  sftp_end(s, rc);
  if (rc < 0 || too_big) {
    free(buf);
    return LK_FAIL;
  }
  buf[n] = 0;
  *data = buf;
  *len = n;
  return LK_OK;
}

int lk_write_file(lk_session *s, const char *path, const char *data, size_t len, char *err) {
  long rc = LK_FAIL;
  sftp_begin(s);
  LIBSSH2_SFTP_HANDLE *h =
      open_file(s, s->sftp, path, LIBSSH2_FXF_WRITE | LIBSSH2_FXF_CREAT | LIBSSH2_FXF_TRUNC);
  if (h) {
    size_t off = 0;
    rc = 0;
    while (off < len) {
      RUN(rc, libssh2_sftp_write(h, data + off, len - off), op_deadline());
      if (rc < 0) break;
      off += (size_t)rc;
    }
  }
  if (rc < 0) sftp_err(s, s->sftp, err, "Could not write the file");
  if (h && rc != LIBSSH2_ERROR_TIMEOUT) {
    int crc = close_handle(s, h);
    if (rc >= 0 && crc < 0) {
      sftp_err(s, s->sftp, err, "Could not finish the file");
      rc = crc;
    }
  }
  sftp_end(s, rc);
  return rc < 0 ? LK_FAIL : LK_OK;
}

int lk_mkdir(lk_session *s, const char *path, char *err) {
  int rc;
  sftp_begin(s);
  RUN(rc, libssh2_sftp_mkdir(s->sftp, path, 0755), op_deadline());
  if (rc) sftp_err(s, s->sftp, err, "Could not create the folder");
  sftp_end(s, rc);
  return rc ? LK_FAIL : LK_OK;
}

int lk_rename(lk_session *s, const char *from, const char *to, char *err) {
  int rc;
  sftp_begin(s);
  /* No overwrite flag: renaming onto an existing file must not replace it. */
  RUN(rc, libssh2_sftp_rename_ex(s->sftp, from, (unsigned int)strlen(from), to, (unsigned int)strlen(to), 0),
      op_deadline());
  if (rc) sftp_err(s, s->sftp, err, "Could not rename");
  sftp_end(s, rc);
  return rc ? LK_FAIL : LK_OK;
}

typedef struct {
  char **names;
  size_t n, cap;
} name_list;

static void collect_name(void *ctx, const lk_entry *e) {
  name_list *l = ctx;
  if (l->n == l->cap) l->names = realloc(l->names, (l->cap = l->cap ? l->cap * 2 : 32) * sizeof *l->names);
  l->names[l->n++] = strdup(e->name);
}

static long remove_locked(lk_session *s, const char *path, char *err) {
  LIBSSH2_SFTP_ATTRIBUTES a;
  long rc;
  RUN(rc, libssh2_sftp_lstat(s->sftp, path, &a), op_deadline());
  if (rc) {
    sftp_err(s, s->sftp, err, "Could not delete");
    return rc;
  }
  /* lstat, so a link to a folder is unlinked and never followed. */
  if (!LIBSSH2_SFTP_S_ISDIR(a.permissions)) {
    RUN(rc, libssh2_sftp_unlink(s->sftp, path), op_deadline());
    if (rc) sftp_err(s, s->sftp, err, "Could not delete");
    return rc;
  }
  name_list l = {0};
  rc = list_locked(s, path, collect_name, &l, err);
  for (size_t i = 0; i < l.n; i++) {
    if (rc >= 0) {
      size_t size = strlen(path) + strlen(l.names[i]) + 2;
      char *child = malloc(size);
      snprintf(child, size, "%s/%s", path, l.names[i]);
      rc = remove_locked(s, child, err);
      free(child);
    }
    free(l.names[i]);
  }
  free(l.names);
  if (rc < 0) return rc;
  RUN(rc, libssh2_sftp_rmdir(s->sftp, path), op_deadline());
  if (rc) sftp_err(s, s->sftp, err, "Could not delete");
  return rc;
}

int lk_remove(lk_session *s, const char *path, char *err) {
  if (!strcmp(path, "/") || !*path) {
    set_err(err, "Refusing to delete root");
    return LK_FAIL;
  }
  sftp_begin(s);
  long rc = remove_locked(s, path, err);
  sftp_end(s, rc);
  return rc < 0 ? LK_FAIL : LK_OK;
}

#define XFER_BUF (256 * 1024)

int lk_upload(lk_session *s, const char *local, const char *remote, lk_progress_cb cb, void *ctx, char *err) {
  FILE *f = fopen(local, "rb");
  if (!f) {
    snprintf(err, LK_ERR_SIZE, "Could not open the selected file: %s", strerror(errno));
    return LK_FAIL;
  }
  LIBSSH2_SFTP *sftp = open_sftp(s, op_deadline(), err);
  if (!sftp) {
    fclose(f);
    return LK_FAIL;
  }
  char *buf = malloc(XFER_BUF);
  uint64_t sent = 0;
  long rc = LK_FAIL;
  int cancelled = 0;

  fl_lock(&s->io);
  LIBSSH2_SFTP_HANDLE *h = open_file(s, sftp, remote, LIBSSH2_FXF_WRITE | LIBSSH2_FXF_CREAT | LIBSSH2_FXF_TRUNC);
  if (!h) sftp_err(s, sftp, err, "Could not create the file");
  fl_unlock(&s->io);

  if (h) {
    size_t n;
    rc = 0;
    while (rc >= 0 && !cancelled && (n = fread(buf, 1, XFER_BUF, f)) > 0) {
      size_t off = 0;
      while (off < n) {
        fl_lock(&s->io);
        RUN(rc, libssh2_sftp_write(h, buf + off, n - off), op_deadline());
        if (rc < 0) sftp_err(s, sftp, err, "Upload failed");
        fl_unlock(&s->io);
        if (rc < 0) break;
        off += (size_t)rc;
        sent += (uint64_t)rc;
        if (cb && !cb(ctx, sent)) {
          cancelled = 1;
          break;
        }
      }
    }
    if (rc >= 0 && !cancelled && ferror(f)) {
      set_err(err, "Could not read the selected file");
      rc = LK_FAIL;
    }
    fl_lock(&s->io);
    int crc = close_handle(s, h);
    if (rc >= 0 && crc < 0) {
      sftp_err(s, sftp, err, "Could not finish the upload");
      rc = crc;
    }
    if (cancelled) {
      int urc;
      (void)urc;
      RUN(urc, libssh2_sftp_unlink(sftp, remote), op_deadline());
    }
    fl_unlock(&s->io);
  }
  close_sftp(s, sftp);
  free(buf);
  fclose(f);
  if (cancelled) {
    set_err(err, "UPLOAD_CANCELLED");
    return LK_CANCELLED;
  }
  return rc < 0 ? LK_FAIL : LK_OK;
}

int lk_download(lk_session *s, const char *remote, const char *local, lk_progress_cb cb, void *ctx, char *err) {
  LIBSSH2_SFTP *sftp = open_sftp(s, op_deadline(), err);
  if (!sftp) return LK_FAIL;
  FILE *f = NULL;
  char *buf = malloc(XFER_BUF);
  uint64_t got = 0;
  long rc = LK_FAIL;
  int cancelled = 0;

  fl_lock(&s->io);
  LIBSSH2_SFTP_HANDLE *h = open_file(s, sftp, remote, LIBSSH2_FXF_READ);
  if (!h) sftp_err(s, sftp, err, "Could not open the file");
  fl_unlock(&s->io);

  if (h) {
    f = fopen(local, "wb");
    if (!f) snprintf(err, LK_ERR_SIZE, "Could not save the file: %s", strerror(errno));
    while (f) {
      fl_lock(&s->io);
      RUN(rc, libssh2_sftp_read(h, buf, XFER_BUF), op_deadline());
      if (rc < 0) sftp_err(s, sftp, err, "Download failed");
      fl_unlock(&s->io);
      if (rc <= 0) break;
      if (fwrite(buf, 1, (size_t)rc, f) != (size_t)rc) {
        set_err(err, "Could not save the file. Is the phone full?");
        rc = LK_FAIL;
        break;
      }
      got += (uint64_t)rc;
      if (cb && !cb(ctx, got)) {
        cancelled = 1;
        set_err(err, "Download cancelled");
        break;
      }
    }
    fl_lock(&s->io);
    close_handle(s, h);
    fl_unlock(&s->io);
  }
  close_sftp(s, sftp);
  free(buf);
  if (f && fclose(f) && rc >= 0) {
    set_err(err, "Could not save the file. Is the phone full?");
    rc = LK_FAIL;
  }
  if (f && (rc < 0 || cancelled)) remove(local);
  return cancelled ? LK_CANCELLED : rc < 0 ? LK_FAIL : LK_OK;
}

/* ---------- channels ---------- */

static LIBSSH2_CHANNEL *open_channel(lk_session *s, int remote_port, int64_t deadline, char *err) {
  LIBSSH2_CHANNEL *ch;
  pthread_mutex_lock(&s->open_mu);
  fl_lock(&s->io);
  if (remote_port)
    RUN_PTR(ch, libssh2_channel_direct_tcpip_ex(s->ssh, "127.0.0.1", remote_port, "127.0.0.1", 22), deadline);
  else
    RUN_PTR(ch, libssh2_channel_open_session(s->ssh), deadline);
  if (!ch) {
    if (libssh2_session_last_errno(s->ssh) == LIBSSH2_ERROR_EAGAIN) kill_session(s);
    ssh_err(s, err, "Could not open a channel");
  }
  fl_unlock(&s->io);
  pthread_mutex_unlock(&s->open_mu);
  return ch;
}

/* One non-blocking read, io held. */
static ssize_t read_channel(lk_session *s, LIBSSH2_CHANNEL *ch, int stream, char *buf, size_t size) {
  ssize_t n = libssh2_channel_read_ex(ch, stream, buf, size);
  if (is_socket_error(n)) kill_session(s);
  return n;
}

/* io must not be held. */
static void free_channel(lk_session *s, LIBSSH2_CHANNEL *ch) {
  int rc;
  (void)rc;
  fl_lock(&s->io);
  RUN(rc, libssh2_channel_free(ch), now_ms() + 5000);
  fl_unlock(&s->io);
}

typedef struct {
  char *p;
  size_t n, cap;
} bytes;

#define EXEC_MAX (8 * 1024 * 1024)

static void put(bytes *b, const char *data, size_t n) {
  if (b->n + n > EXEC_MAX) n = EXEC_MAX - b->n;
  if (b->n + n + 1 > b->cap) b->p = realloc(b->p, b->cap = (b->n + n + 1) * 2);
  memcpy(b->p + b->n, data, n);
  b->n += n;
  b->p[b->n] = 0;
}

int lk_exec(lk_session *s, const char *cmd, int timeout_ms, char **out, size_t *out_len, char **errout,
            size_t *errout_len, int *exit_code, char *err) {
  int64_t deadline = now_ms() + timeout_ms;
  LIBSSH2_CHANNEL *ch = open_channel(s, 0, op_deadline(), err);
  if (!ch) return LK_FAIL;
  bytes b[2] = {{0}};
  put(&b[0], "", 0);
  put(&b[1], "", 0);
  int rc;
  char buf[16384];

  fl_lock(&s->io);
  *exit_code = -1;
  RUN(rc, libssh2_channel_exec(ch, cmd), deadline);
  if (rc) ssh_err(s, err, "Could not run the command");
  while (!rc) {
    int got = 0;
    for (int stream = 0; stream < 2; stream++) {
      ssize_t n = read_channel(s, ch, stream, buf, sizeof buf);
      if (n > 0) {
        put(&b[stream], buf, (size_t)n);
        got = 1;
      } else if (n < 0 && n != LIBSSH2_ERROR_EAGAIN) {
        ssh_err(s, err, "The command was interrupted");
        rc = LK_FAIL;
      }
    }
    if (rc || got) {
      if (now_ms() > deadline) break;
      continue;
    }
    if (libssh2_channel_eof(ch)) {
      int crc;
      RUN(crc, libssh2_channel_wait_closed(ch), deadline);
      if (!crc) *exit_code = libssh2_channel_get_exit_status(ch);
      break;
    }
    if (wait_io(s, deadline, 10)) {
      if (atomic_load(&s->dead)) {
        ssh_err(s, err, "");
        rc = LK_FAIL;
      }
      break; /* On timeout, return what arrived with exit code -1. */
    }
  }
  fl_unlock(&s->io);
  free_channel(s, ch);
  if (rc) {
    free(b[0].p);
    free(b[1].p);
    return LK_FAIL;
  }
  *out = b[0].p;
  *out_len = b[0].n;
  *errout = b[1].p;
  *errout_len = b[1].n;
  return LK_OK;
}

/* ---------- shell ---------- */

/* Length of an incomplete UTF-8 sequence at the end of the buffer. */
static size_t utf8_tail(const char *buf, size_t n) {
  for (size_t back = 1; back <= 3 && back <= n; back++) {
    unsigned char c = (unsigned char)buf[n - back];
    if ((c & 0xC0) == 0x80) continue;
    size_t need = c >= 0xF0 ? 4 : c >= 0xE0 ? 3 : c >= 0xC0 ? 2 : 1;
    return need > back ? back : 0;
  }
  return 0;
}

static void *shell_main(void *arg) {
  lk_shell *sh = arg;
  lk_session *s = sh->s;
  char buf[16384];
  size_t keep = 0;
  while (!atomic_load(&sh->stop)) {
    fl_lock(&s->io);
    ssize_t n = read_channel(s, sh->ch, 0, buf + keep, sizeof buf - keep);
    int eof = n == 0 && libssh2_channel_eof(sh->ch);
    int fail = 0;
    if (n == LIBSSH2_ERROR_EAGAIN || (n == 0 && !eof)) fail = wait_io(s, 0, 50);
    fl_unlock(&s->io);
    if (n > 0) {
      size_t total = keep + (size_t)n;
      keep = utf8_tail(buf, total);
      if (total > keep) sh->cb(sh->ctx, buf, total - keep);
      memmove(buf, buf + total - keep, keep);
    } else if (eof || fail || (n < 0 && n != LIBSSH2_ERROR_EAGAIN)) {
      break;
    }
  }
  atomic_store(&sh->closed, 1);
  sh->cb(sh->ctx, NULL, 0);
  return NULL;
}

lk_shell *lk_shell_open(lk_session *s, int cols, int rows, lk_shell_cb cb, void *ctx, char *err) {
  LIBSSH2_CHANNEL *ch = open_channel(s, 0, op_deadline(), err);
  if (!ch) return NULL;
  int rc;
  static const char term[] = "xterm-256color";
  fl_lock(&s->io);
  RUN(rc, libssh2_channel_request_pty_ex(ch, term, sizeof term - 1, NULL, 0, cols, rows, 0, 0), op_deadline());
  if (!rc) RUN(rc, libssh2_channel_shell(ch), op_deadline());
  if (rc) ssh_err(s, err, "Could not start a shell");
  fl_unlock(&s->io);
  if (rc) {
    free_channel(s, ch);
    return NULL;
  }
  lk_shell *sh = calloc(1, sizeof *sh);
  sh->s = s;
  sh->ch = ch;
  sh->cb = cb;
  sh->ctx = ctx;
  pthread_mutex_init(&sh->write_mu, NULL);
  if (pthread_create(&sh->thread, NULL, shell_main, sh)) {
    set_err(err, "Could not start a shell");
    free_channel(s, ch);
    pthread_mutex_destroy(&sh->write_mu);
    free(sh);
    return NULL;
  }
  return sh;
}

int lk_shell_write(lk_shell *sh, const char *data, size_t len, char *err) {
  lk_session *s = sh->s;
  size_t off = 0;
  long rc = 0;
  if (atomic_load(&sh->closed)) {
    set_err(err, "SHELL_CLOSED");
    return LK_FAIL;
  }
  pthread_mutex_lock(&sh->write_mu);
  fl_lock(&s->io);
  while (off < len) {
    RUN(rc, libssh2_channel_write(sh->ch, data + off, len - off), op_deadline());
    if (rc < 0) {
      ssh_err(s, err, "Could not write to the shell");
      break;
    }
    off += (size_t)rc;
  }
  fl_unlock(&s->io);
  pthread_mutex_unlock(&sh->write_mu);
  return rc < 0 ? LK_FAIL : LK_OK;
}

int lk_shell_resize(lk_shell *sh, int cols, int rows) {
  lk_session *s = sh->s;
  int rc;
  if (atomic_load(&sh->closed)) return LK_FAIL;
  pthread_mutex_lock(&sh->write_mu);
  fl_lock(&s->io);
  RUN(rc, libssh2_channel_request_pty_size(sh->ch, cols, rows), op_deadline());
  fl_unlock(&s->io);
  pthread_mutex_unlock(&sh->write_mu);
  return rc ? LK_FAIL : LK_OK;
}

void lk_shell_close(lk_shell *sh) {
  atomic_store(&sh->stop, 1);
  pthread_join(sh->thread, NULL);
  free_channel(sh->s, sh->ch);
  pthread_mutex_destroy(&sh->write_mu);
  free(sh);
}

/* ---------- tunnels ---------- */

typedef struct {
  lk_session *s;
  int fd, remote_port;
} tunnel;

static void thread_done(lk_session *s) {
  pthread_mutex_lock(&s->threads_mu);
  s->threads--;
  pthread_cond_broadcast(&s->threads_cv);
  pthread_mutex_unlock(&s->threads_mu);
}

static int spawn(lk_session *s, void *(*fn)(void *), void *arg) {
  pthread_t t;
  pthread_mutex_lock(&s->threads_mu);
  s->threads++;
  pthread_mutex_unlock(&s->threads_mu);
  if (pthread_create(&t, NULL, fn, arg)) {
    thread_done(s);
    return LK_FAIL;
  }
  pthread_detach(t);
  return LK_OK;
}

static int send_all(lk_session *s, int fd, const char *data, size_t n) {
  while (n) {
#ifdef MSG_NOSIGNAL
    ssize_t w = send(fd, data, n, MSG_NOSIGNAL);
#else
    ssize_t w = send(fd, data, n, 0);
#endif
    if (w > 0) {
      data += w;
      n -= (size_t)w;
    } else if (w < 0 && (errno == EAGAIN || errno == EINTR)) {
      struct pollfd p = {fd, POLLOUT, 0};
      poll(&p, 1, 200);
      if (atomic_load(&s->dead)) return LK_FAIL;
    } else {
      return LK_FAIL;
    }
  }
  return LK_OK;
}

static void *tunnel_main(void *arg) {
  tunnel *t = arg;
  lk_session *s = t->s;
  char err[LK_ERR_SIZE], buf[32768];
  int client_open = 1;
  LIBSSH2_CHANNEL *ch = open_channel(s, t->remote_port, op_deadline(), err);
  while (ch && !atomic_load(&s->dead)) {
    int busy = 0;
    fl_lock(&s->io);
    ssize_t n = read_channel(s, ch, 0, buf, sizeof buf);
    int eof = n == 0 && libssh2_channel_eof(ch);
    fl_unlock(&s->io);
    if (n > 0) {
      busy = 1;
      if (send_all(s, t->fd, buf, (size_t)n)) break;
    } else if (eof || (n < 0 && n != LIBSSH2_ERROR_EAGAIN)) {
      break;
    }
    if (client_open) {
      ssize_t r = recv(t->fd, buf, sizeof buf, 0);
      if (r > 0) {
        size_t off = 0;
        long rc = 0;
        busy = 1;
        fl_lock(&s->io);
        while (off < (size_t)r) {
          RUN(rc, libssh2_channel_write(ch, buf + off, (size_t)r - off), op_deadline());
          if (rc < 0) break;
          off += (size_t)rc;
        }
        fl_unlock(&s->io);
        if (rc < 0) break;
      } else if (r == 0) {
        int rc;
        (void)rc;
        client_open = 0;
        fl_lock(&s->io);
        RUN(rc, libssh2_channel_send_eof(ch), op_deadline());
        fl_unlock(&s->io);
      } else if (errno != EAGAIN && errno != EINTR) {
        break;
      }
    }
    if (!busy) {
      struct pollfd p[2] = {{s->fd, POLLIN, 0}, {t->fd, POLLIN, 0}};
      poll(p, client_open ? 2 : 1, 25);
    }
  }
  if (ch) free_channel(s, ch);
  close(t->fd);
  free(t);
  thread_done(s);
  return NULL;
}

static void *forward_main(void *arg) {
  forward *f = arg;
  lk_session *s = f->s;
  while (!atomic_load(&f->stop) && !atomic_load(&s->dead)) {
    struct pollfd p = {f->listen_fd, POLLIN, 0};
    if (poll(&p, 1, 200) <= 0) continue;
    int fd = accept(f->listen_fd, NULL, NULL);
    if (fd < 0) continue;
    int one = 1;
    (void)one;
#ifdef SO_NOSIGPIPE
    setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &one, sizeof one);
#endif
    fcntl(fd, F_SETFL, fcntl(fd, F_GETFL, 0) | O_NONBLOCK);
    tunnel *t = malloc(sizeof *t);
    t->s = s;
    t->fd = fd;
    t->remote_port = f->remote_port;
    if (spawn(s, tunnel_main, t)) {
      close(fd);
      free(t);
    }
  }
  close(f->listen_fd);
  pthread_mutex_lock(&s->threads_mu);
  for (forward **pp = &s->forwards; *pp; pp = &(*pp)->next) {
    if (*pp == f) {
      *pp = f->next;
      break;
    }
  }
  pthread_mutex_unlock(&s->threads_mu);
  free(f);
  thread_done(s);
  return NULL;
}

int lk_forward_start(lk_session *s, int remote_port, char *err) {
  struct sockaddr_in a;
  socklen_t len = sizeof a;
  if (atomic_load(&s->dead)) {
    set_err(err, "SESSION_DISCONNECTED");
    return LK_FAIL;
  }
  int fd = socket(AF_INET, SOCK_STREAM, 0);
  memset(&a, 0, sizeof a);
  a.sin_family = AF_INET;
  a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  if (fd < 0 || bind(fd, (struct sockaddr *)&a, sizeof a) || listen(fd, 16) ||
      getsockname(fd, (struct sockaddr *)&a, &len)) {
    snprintf(err, LK_ERR_SIZE, "Could not open a local port: %s", strerror(errno));
    if (fd >= 0) close(fd);
    return LK_FAIL;
  }
  fcntl(fd, F_SETFL, fcntl(fd, F_GETFL, 0) | O_NONBLOCK);
  int port = ntohs(a.sin_port);
  forward *f = calloc(1, sizeof *f);
  f->s = s;
  f->listen_fd = fd;
  f->local_port = port;
  f->remote_port = remote_port;
  pthread_mutex_lock(&s->threads_mu);
  f->next = s->forwards;
  s->forwards = f;
  pthread_mutex_unlock(&s->threads_mu);
  if (spawn(s, forward_main, f)) {
    pthread_mutex_lock(&s->threads_mu);
    s->forwards = f->next;
    pthread_mutex_unlock(&s->threads_mu);
    close(fd);
    free(f);
    set_err(err, "Could not start the tunnel");
    return LK_FAIL;
  }
  return port;
}

void lk_forward_stop(lk_session *s, int local_port) {
  pthread_mutex_lock(&s->threads_mu);
  for (forward *f = s->forwards; f; f = f->next)
    if (f->local_port == local_port) atomic_store(&f->stop, 1);
  pthread_mutex_unlock(&s->threads_mu);
}
