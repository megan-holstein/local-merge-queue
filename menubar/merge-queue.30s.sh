#!/bin/bash
# <xbar.title>Merge queue</xbar.title>
# <xbar.version>v1.0</xbar.version>
# <xbar.author.github>megan-holstein</xbar.author.github>
# <xbar.desc>Shows what is in the local-merge-queue: the entries waiting, any stalled entry, and the landing run in progress. It only shows; it approves, lands and reorders nothing.</xbar.desc>
# <xbar.abouturl>https://github.com/megan-holstein/local-merge-queue</xbar.abouturl>
# <xbar.dependencies>local-merge-queue,node</xbar.dependencies>
# <swiftbar.hideAbout>true</swiftbar.hideAbout>
# <swiftbar.hideRunInTerminal>true</swiftbar.hideRunInTerminal>
# <swiftbar.hideLastUpdated>true</swiftbar.hideLastUpdated>
# <swiftbar.refreshOnOpen>true</swiftbar.refreshOnOpen>
#
# Install with `local-merge-queue menubar install`, which links this file into SwiftBar's plugin
# folder. SwiftBar runs it every 30 seconds, and again each time the menu opens.
#
# It calls `local-merge-queue status --json` and hands the answer to render.mjs, which draws it.
# The tool is found, in order, as: $LOCAL_MERGE_QUEUE_BIN (a command; it may be a command and its
# first argument, such as `node /path/to/local-merge-queue.mjs`), `local-merge-queue` on the PATH
# (a shim that pins a configuration and a state folder keeps working), and the local-merge-queue.mjs
# beside this file's repository, with the tool's default configuration and state folders.
#
# SwiftBar starts plugins with a bare environment. To give the item a variable (LOCAL_MERGE_QUEUE_BIN,
# LOCAL_MERGE_QUEUE_CONFIG, LOCAL_MERGE_QUEUE_STATE), put VAR=value lines (shell syntax: quote a value with a space) in
# ${XDG_CONFIG_HOME:-~/.config}/local-merge-queue/menubar.env, which this script reads if it exists.

envfile="${XDG_CONFIG_HOME:-$HOME/.config}/local-merge-queue/menubar.env"
if [ -f "$envfile" ]; then set -a; . "$envfile"; set +a; fi

export PATH="$HOME/bin:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"

# SwiftBar runs the symlink; the files this script needs sit beside the file it points to.
self="$0"
while [ -L "$self" ]; do
  target="$(readlink "$self")"
  case "$target" in /*) self="$target" ;; *) self="$(dirname "$self")/$target" ;; esac
done
here="$(cd "$(dirname "$self")" && pwd -P)"

command -v node >/dev/null 2>&1 || { printf '| sfimage=exclamationmark.circle\n---\nNode.js is not installed, so the merge queue item cannot draw | symbolize=false\n'; exit 0; }

if [ -n "$LOCAL_MERGE_QUEUE_BIN" ]; then
  read -r -a tool <<<"$LOCAL_MERGE_QUEUE_BIN"
elif command -v local-merge-queue >/dev/null 2>&1; then
  tool=(local-merge-queue)
elif [ -f "$here/../local-merge-queue.mjs" ]; then
  tool=(node "$here/../local-merge-queue.mjs")
else
  exec node "$here/render.mjs" --missing
fi

exec node "$here/render.mjs" --run "${tool[@]}"
