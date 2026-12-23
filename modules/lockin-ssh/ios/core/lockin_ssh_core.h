/*
 * Lock in SSH core: a small blocking API over libssh2 that is safe to call
 * from many threads on one connection. Plain C with no Apple dependencies, so
 * the same file is tested on Linux (see ../../test).
 */
#ifndef LOCKIN_SSH_CORE_H
#define LOCKIN_SSH_CORE_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define LK_ERR_SIZE 256

typedef struct lk_session lk_session;
typedef struct lk_shell lk_shell;

typedef struct {
  const char *name;
  uint64_t size;
  uint64_t mtime; /* seconds */
  uint32_t mode;  /* POSIX mode, including the file type bits */
} lk_entry;

typedef void (*lk_entry_cb)(void *ctx, const lk_entry *entry);
/* Return 0 to cancel the transfer. */
typedef int (*lk_progress_cb)(void *ctx, uint64_t transferred);
/* data == NULL means the shell has closed. Called on the shell's own thread. */
typedef void (*lk_shell_cb)(void *ctx, const char *data, size_t len);

#define LK_OK 0
#define LK_FAIL (-1)
#define LK_CANCELLED (-2)

/* Connects without credentials ("none", then an empty password). */
lk_session *lk_connect(const char *host, int port, const char *user, int timeout_ms, char *err);
/* Closes the socket and joins every shell and tunnel. Safe to call twice. */
void lk_disconnect(lk_session *s);
/* Frees the session. No other call on it may be running. */
void lk_free(lk_session *s);
int lk_is_alive(lk_session *s);
const char *lk_home(lk_session *s);

/* Round trip in ms, or LK_FAIL. */
int lk_ping(lk_session *s, int timeout_ms, char *err);
/* Output buffers are NUL terminated and released with free(). */
int lk_exec(lk_session *s, const char *cmd, int timeout_ms, char **out, size_t *out_len, char **errout,
            size_t *errout_len, int *exit_code, char *err);

int lk_list(lk_session *s, const char *path, lk_entry_cb cb, void *ctx, char *err);
int lk_read_file(lk_session *s, const char *path, size_t max, char **data, size_t *len, char *err);
int lk_write_file(lk_session *s, const char *path, const char *data, size_t len, char *err);
int lk_mkdir(lk_session *s, const char *path, char *err);
int lk_rename(lk_session *s, const char *from, const char *to, char *err);
int lk_remove(lk_session *s, const char *path, char *err);
int lk_upload(lk_session *s, const char *local, const char *remote, lk_progress_cb cb, void *ctx, char *err);
int lk_download(lk_session *s, const char *remote, const char *local, lk_progress_cb cb, void *ctx, char *err);

lk_shell *lk_shell_open(lk_session *s, int cols, int rows, lk_shell_cb cb, void *ctx, char *err);
int lk_shell_write(lk_shell *sh, const char *data, size_t len, char *err);
int lk_shell_resize(lk_shell *sh, int cols, int rows);
/* Stops the shell, joins its thread and frees it. Call before lk_free, once,
 * and never from the shell callback. */
void lk_shell_close(lk_shell *sh);

/* Listens on 127.0.0.1 and tunnels to 127.0.0.1:remote_port on the server.
 * Returns the local port, or LK_FAIL. */
int lk_forward_start(lk_session *s, int remote_port, char *err);
void lk_forward_stop(lk_session *s, int local_port);

#ifdef __cplusplus
}
#endif
#endif
