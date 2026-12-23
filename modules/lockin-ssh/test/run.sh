#!/bin/bash
# Builds the SSH core for this machine and tests it against a local server.
# Needs a C compiler, OpenSSL headers and python3 with asyncssh.
# Usage: run.sh WORKDIR   (a new folder; it is left in place afterwards)
set -euo pipefail
W=$1
mkdir "$W" "$W/root" "$W/obj" "$W/work"
W=$(realpath "$W")
cd "$(dirname "$0")/.."
V=ios/vendor/libssh2
FLAGS=${SANITIZE:--fsanitize=address,undefined}
PORT=${PORT:-2222}
HTTP=${HTTP:-2280}

for f in "$V"/src/*.c; do
  case $f in */openssl.c | */blowfish.c) continue ;; esac
  # shellcheck disable=SC2086
  cc -g -O1 $FLAGS -DHAVE_CONFIG_H -I$V/include -I$V/src -c "$f" -o "$W/obj/$(basename "$f").o" &
done
wait
# shellcheck disable=SC2086
cc -g -O1 -Wall -Wextra $FLAGS -I$V/include -Iios/core ios/core/lockin_ssh_core.c test/core_test.c \
  "$W"/obj/*.o -lssl -lcrypto -lz -lpthread -o "$W/core_test"
head -c 30000000 /dev/urandom >"$W/work/big"

python3 test/server.py "$PORT" "$W/root" &
SERVER=$!
python3 -m http.server "$HTTP" --bind 127.0.0.1 --directory "$W/root" >"$W/http.log" 2>&1 &
WEB=$!
trap 'kill $SERVER $WEB' EXIT
sleep 2
timeout 100 "$W/core_test" "$PORT" "$W/root" "$HTTP" "$W/work"
