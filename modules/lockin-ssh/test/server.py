"""Passwordless SSH + SFTP server for tests, on 127.0.0.1 only.

Usage: server.py PORT ROOT
SFTP changes outside ROOT are refused, so a bug in the client cannot touch
anything but the test folder.
"""
import asyncio
import fcntl
import os
import pty
import struct
import sys
import termios

import asyncssh

PORT, ROOT = int(sys.argv[1]), os.path.realpath(sys.argv[2])


class Server(asyncssh.SSHServer):
    def begin_auth(self, username):
        return username == 'locked'  # everyone else signs in without credentials

    def connection_lost(self, exc):
        if exc:
            print('server: connection lost:', repr(exc), flush=True)

    def password_auth_supported(self):
        return True

    def validate_password(self, username, password):
        return False

    def connection_requested(self, dest_host, dest_port, orig_host, orig_port):
        return dest_host == '127.0.0.1'


def guard(path):
    parent = os.path.realpath(os.path.dirname(os.fsdecode(path)))
    if parent != ROOT and not parent.startswith(ROOT + os.sep):
        raise asyncssh.SFTPPermissionDenied('outside the test folder')


class Sftp(asyncssh.SFTPServer):
    def realpath(self, path):
        return os.fsencode(ROOT) if path in (b'.', b'') else super().realpath(path)

    def open(self, path, pflags, attrs):
        if pflags & (asyncssh.FXF_WRITE | asyncssh.FXF_CREAT | asyncssh.FXF_TRUNC):
            guard(path)
        return super().open(path, pflags, attrs)

    def remove(self, path):
        guard(path)
        return super().remove(path)

    def rmdir(self, path):
        guard(path)
        return super().rmdir(path)

    def mkdir(self, path, attrs):
        guard(path)
        return super().mkdir(path, attrs)

    def rename(self, oldpath, newpath):
        guard(oldpath)
        guard(newpath)
        return super().rename(oldpath, newpath)


async def handle(process):
    try:
        await serve(process)
    except BrokenPipeError:
        pass  # the client closed the channel first, which must not end the connection


async def serve(process):
    if process.command:
        p = await asyncio.create_subprocess_shell(
            process.command, stdin=asyncio.subprocess.DEVNULL, stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE, cwd=ROOT)
        out, err = await p.communicate()
        process.stdout.write(out)
        process.stderr.write(err)
        process.exit(p.returncode)
        return
    master, slave = pty.openpty()
    cols, rows = process.term_size[:2]
    fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack('HHHH', rows, cols, 0, 0))
    env = {**os.environ, 'TERM': 'xterm-256color', 'BASH_SILENCE_DEPRECATION_WARNING': '1', 'CLICOLOR_FORCE': '1',
           'PS1': r'\[\e[32m\]root@box\[\e[0m\]:\[\e[34m\]\W\[\e[0m\]$ '}
    p = await asyncio.create_subprocess_exec(
        'bash', '--norc', '--noprofile', '-i', stdin=slave, stdout=slave, stderr=slave, cwd=ROOT, env=env,
        start_new_session=True, preexec_fn=lambda: fcntl.ioctl(0, termios.TIOCSCTTY, 0))
    os.close(slave)
    loop = asyncio.get_running_loop()

    async def from_client():
        while True:
            try:
                data = await process.stdin.read(4096)
            except asyncssh.TerminalSizeChanged as c:
                fcntl.ioctl(master, termios.TIOCSWINSZ, struct.pack('HHHH', c.height, c.width, 0, 0))
                continue
            if not data:
                p.terminate()
                break
            os.write(master, data)

    t = asyncio.create_task(from_client())
    while True:
        try:
            data = await loop.run_in_executor(None, os.read, master, 4096)
        except OSError:
            break
        if not data:
            break
        process.stdout.write(data)
    t.cancel()
    process.exit(await p.wait())


async def main():
    await asyncssh.create_server(
        Server, '127.0.0.1', PORT, server_host_keys=[asyncssh.generate_private_key('ssh-ed25519')],
        process_factory=handle, sftp_factory=Sftp, encoding=None)
    print('ready', flush=True)
    await asyncio.Event().wait()


asyncio.run(main())
