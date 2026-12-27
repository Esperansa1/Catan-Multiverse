#!/usr/bin/env bash
# The types of the server and client come from packages/rules/dist, so rebuild it whenever a rules source file changes.
file=$(node -p 'JSON.parse(require("fs").readFileSync(0)).tool_input.file_path')
file=${file//\\//} # not in node: Git Bash rewrites a lone "/" in a command's arguments
[[ $file == */packages/rules/src/* ]] || exit 0
cd "${file%%/packages/rules/src/*}" || exit 0
# Exit code 2 is what shows the type errors to Claude.
npm run build -w @hex/rules --silent >&2 || exit 2
