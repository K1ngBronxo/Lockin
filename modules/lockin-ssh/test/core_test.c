/* Host test for lockin_ssh_core. Usage: core_test PORT ROOT HTTP_PORT WORKDIR */
#include <arpa/inet.h>
#include <pthread.h>
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/time.h>
#include <unistd.h>

#include "lockin_ssh_core.h"

#define BIG 30000000
static char err[LK_ERR_SIZE], root[512], work[512], big[600];
static int checks;
#define CHECK(c)                                                        \
  do {                                                                  \
    checks++;                                                           \
    if (!(c)) {                                                         \
      printf("FAIL %s:%d %s (err: %s)\n", __FILE__, __LINE__, #c, err); \
      exit(1);                                                          \
    }                                                                   \
  } while (0)

static long ms(void) {
  struct timeval t;
  gettimeofday(&t, 0);
  return t.tv_sec * 1000L + t.tv_usec / 1000;
}

static char *at(const char *name) {
  static char b[8][1024];
  static int i;
  i = (i + 1) % 8;
  snprintf(b[i], 1024, "%s/%s", root, name);
  return b[i];
}

static pthread_mutex_t mu = PTHREAD_MUTEX_INITIALIZER;
static char term[1 << 20];
static size_t term_n;
static atomic_int term_closed;

static void on_shell(void *ctx, const char *d, size_t n) {
  (void)ctx;
  if (!d) {
    atomic_fetch_add(&term_closed, 1);
    return;
  }
  pthread_mutex_lock(&mu);
  if (term_n + n < sizeof term) {
    memcpy(term + term_n, d, n);
    term_n += n;
  }
  pthread_mutex_unlock(&mu);
}

static int term_has(const char *s, int timeout) {
  for (long end = ms() + timeout; ms() < end; usleep(5000)) {
    pthread_mutex_lock(&mu);
    term[term_n] = 0;
    int ok = strstr(term, s) != NULL;
    pthread_mutex_unlock(&mu);
    if (ok) return 1;
  }
  return 0;
}

#define UNAME "h\xc3\xa9llo w.txt"
static int found_file, found_dir, entries;
static void on_entry(void *c, const lk_entry *e) {
  (void)c;
  entries++;
  if (!strcmp(e->name, UNAME) && e->size == 5 && S_ISREG(e->mode) && e->mtime > 1600000000) found_file = 1;
  if (!strcmp(e->name, "dir") && S_ISDIR(e->mode)) found_dir = 1;
}

static int progress(void *c, uint64_t n) {
  *(uint64_t *)c = n;
  return 1;
}

static int cancel_early(void *c, uint64_t n) {
  (void)c;
  return n < 1000000;
}

static int same_file(const char *a, const char *b) {
  FILE *x = fopen(a, "rb"), *y = fopen(b, "rb");
  static __thread char p[65536], q[65536];
  int same = x && y;
  while (same) {
    size_t n = fread(p, 1, sizeof p, x), m = fread(q, 1, sizeof q, y);
    if (n != m || memcmp(p, q, n)) same = 0;
    if (!n) break;
  }
  if (x) fclose(x);
  if (y) fclose(y);
  return same;
}

typedef struct {
  lk_session *s;
  int i;
} job;

static void *xfer(void *a) {
  job *j = a;
  char e[LK_ERR_SIZE], remote[1024], down[1024];
  uint64_t sent = 0;
  snprintf(remote, sizeof remote, "%s/big%d", root, j->i);
  snprintf(down, sizeof down, "%s/down%d", work, j->i);
  if (lk_upload(j->s, big, remote, progress, &sent, e)) return printf("upload: %s\n", e), (void *)1;
  if (sent != BIG) return (void *)1;
  if (lk_download(j->s, remote, down, progress, &sent, e)) return printf("download: %s\n", e), (void *)1;
  return same_file(big, down) ? NULL : (void *)1;
}

static void *exec_loop(void *a) {
  job *j = a;
  for (int i = 0; i < 25; i++) {
    char *o, *eo, cmd[64], want[64], e[LK_ERR_SIZE];
    size_t n, en;
    int code;
    snprintf(cmd, sizeof cmd, "echo job-%d-%d", j->i, i);
    snprintf(want, sizeof want, "job-%d-%d\n", j->i, i);
    if (lk_exec(j->s, cmd, 12000, &o, &n, &eo, &en, &code, e)) return printf("exec: %s\n", e), (void *)1;
    int ok = !strcmp(o, want) && code == 0;
    free(o);
    free(eo);
    if (!ok) return (void *)1;
  }
  return NULL;
}

static size_t http_get(int port, const char *path) {
  int fd = socket(AF_INET, SOCK_STREAM, 0);
  struct sockaddr_in a = {.sin_family = AF_INET, .sin_port = htons(port), .sin_addr.s_addr = htonl(INADDR_LOOPBACK)};
  struct timeval tv = {10, 0};
  char b[65536];
  size_t total = 0;
  ssize_t r;
  setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof tv);
  if (!connect(fd, (struct sockaddr *)&a, sizeof a)) {
    int n = snprintf(b, sizeof b, "GET %s HTTP/1.0\r\n\r\n", path);
    if (write(fd, b, n) == n)
      while ((r = read(fd, b, sizeof b)) > 0) total += r;
  }
  close(fd);
  return total;
}

static void *http_job(void *a) { return http_get(*(int *)a, "/big0") > BIG ? NULL : (void *)1; }

static int run(lk_session *s, const char *cmd) {
  char *o, *e;
  size_t on, en;
  int code;
  if (lk_exec(s, cmd, 12000, &o, &on, &e, &en, &code, err)) return -1;
  free(o);
  free(e);
  return code;
}

int main(int argc, char **argv) {
  if (argc != 5) return 2;
  int port = atoi(argv[1]), http = atoi(argv[3]);
  snprintf(root, sizeof root, "%s", argv[2]);
  snprintf(work, sizeof work, "%s", argv[4]);
  snprintf(big, sizeof big, "%s/big", work);
  long t0 = ms();

  CHECK(!lk_connect("127.0.0.1", 1, "root", 3000, err) && strstr(err, "Could not reach"));
  CHECK(!lk_connect("no-such-host.invalid", 22, "root", 3000, err) && strstr(err, "Could not find"));
  CHECK(!lk_connect("127.0.0.1", port, "locked", 8000, err) && strstr(err, "needs a password"));
  lk_session *s = lk_connect("127.0.0.1", port, "root", 15000, err);
  CHECK(s);
  CHECK(!strcmp(lk_home(s), root));
  CHECK(lk_ping(s, 5000, err) > 0);

  /* exec */
  char *o, *e;
  size_t on, en;
  int code;
  CHECK(!lk_exec(s, "echo out; echo bad >&2; exit 7", 12000, &o, &on, &e, &en, &code, err));
  CHECK(!strcmp(o, "out\n") && !strcmp(e, "bad\n") && code == 7);
  free(o), free(e);
  CHECK(!lk_exec(s, "head -c 3000000 /dev/zero | tr '\\0' x", 12000, &o, &on, &e, &en, &code, err) && on == 3000000);
  free(o), free(e);
  long t = ms();
  CHECK(!lk_exec(s, "sleep 4", 700, &o, &on, &e, &en, &code, err) && code == -1 && ms() - t < 6500);
  free(o), free(e);

  /* files */
  CHECK(!lk_write_file(s, at(UNAME), "hello", 5, err));
  CHECK(!lk_mkdir(s, at("dir"), err) && !lk_mkdir(s, at("dir/sub"), err));
  CHECK(lk_mkdir(s, at("dir"), err) && err[0]);
  CHECK(!lk_write_file(s, at("dir/sub/a"), "", 0, err));
  CHECK(!lk_mkdir(s, at("keep"), err) && !lk_write_file(s, at("keep/me"), "x", 1, err));
  CHECK(!symlink(at("keep"), at("dir/link")));
  CHECK(!lk_list(s, root, on_entry, NULL, err) && found_file && found_dir);
  CHECK(lk_list(s, at("nope"), on_entry, NULL, err) && strstr(err, "no such file"));
  CHECK(!lk_read_file(s, at(UNAME), 100, &o, &on, err) && on == 5 && !strcmp(o, "hello"));
  free(o);
  CHECK(lk_read_file(s, at(UNAME), 3, &o, &on, err) && strstr(err, "limit"));
  CHECK(!lk_write_file(s, at("other"), "keep", 4, err));
  CHECK(!lk_rename(s, at(UNAME), at("moved"), err) && !access(at("moved"), F_OK));
  /* Deletes a folder tree, and a link inside it without following the link. */
  CHECK(!lk_remove(s, at("dir"), err) && access(at("dir"), F_OK) && !access(at("keep/me"), F_OK));
  CHECK(run(s, "mkdir many && cd many && seq 1 2000 | xargs touch") == 0);
  entries = 0;
  CHECK(!lk_list(s, at("many"), on_entry, NULL, err) && entries == 2000);

  /* shell and resize */
  lk_shell *sh = lk_shell_open(s, 80, 24, on_shell, NULL, err);
  CHECK(sh);
  CHECK(!lk_shell_write(sh, "echo a$((40+2))b\n", 17, err) && term_has("a42b", 5000));
  CHECK(!lk_shell_resize(sh, 57, 31));
  usleep(200000);
  CHECK(!lk_shell_write(sh, "stty size\n", 10, err) && term_has("31 57", 5000));

  /* everything at once: transfers, commands, listing, shell */
  pthread_t th[6];
  job j[6];
  for (int i = 0; i < 6; i++) {
    j[i] = (job){s, i};
    pthread_create(&th[i], NULL, i < 3 ? xfer : exec_loop, &j[i]);
  }
  long worst = 0;
  for (int i = 0; i < 20; i++) {
    int p = lk_ping(s, 15000, err);
    CHECK(p > 0);
    if (p > worst) worst = p;
    usleep(20000);
  }
  CHECK(!lk_shell_write(sh, "echo busy$((1+1))\n", 18, err) && term_has("busy2", 15000));
  for (int i = 0; i < 6; i++) {
    void *r;
    pthread_join(th[i], &r);
    CHECK(!r);
  }
  CHECK(lk_upload(s, big, at("cancelled"), cancel_early, NULL, err) == LK_CANCELLED);
  CHECK(access(at("cancelled"), F_OK));
  CHECK(lk_upload(s, "/nonexistent/file", at("x"), NULL, NULL, err) == LK_FAIL);

  /* tunnel, with parallel downloads */
  int fwd = lk_forward_start(s, http, err);
  CHECK(fwd > 0);
  CHECK(http_get(fwd, "/moved") > 5);
  for (int i = 0; i < 4; i++) pthread_create(&th[i], NULL, http_job, &fwd);
  for (int i = 0; i < 4; i++) {
    void *r;
    pthread_join(th[i], &r);
    CHECK(!r);
  }
  int refused = lk_forward_start(s, 1, err);
  CHECK(refused > 0 && http_get(refused, "/") == 0 && lk_is_alive(s));
  lk_forward_stop(s, fwd);
  usleep(400000);
  CHECK(http_get(fwd, "/moved") == 0);

  /* shell exit */
  CHECK(!lk_shell_write(sh, "exit\n", 5, err));
  for (int i = 0; i < 400 && !term_closed; i++) usleep(10000);
  CHECK(term_closed == 1);
  CHECK(lk_shell_write(sh, "x", 1, err));
  lk_shell_close(sh);

  /* disconnect with a live shell and tunnel */
  sh = lk_shell_open(s, 80, 24, on_shell, NULL, err);
  CHECK(sh);
  lk_disconnect(s);
  CHECK(!lk_is_alive(s) && lk_ping(s, 1000, err) < 0 && !strcmp(err, "SESSION_DISCONNECTED"));
  lk_shell_close(sh);
  lk_free(s);
  printf("OK %d checks in %ld ms, worst ping under load %ld ms\n", checks, ms() - t0, worst);
  return 0;
}
