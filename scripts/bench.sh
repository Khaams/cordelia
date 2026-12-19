#!/usr/bin/env bash
# Lance les joueurs d'un lot en parallèle. Usage : scripts/bench.sh dev|test [mode] [gain dB]
case "$1" in test) set -- "03 04 05" "${@:2}";; *) set -- "00 01 02" "${@:2}";; esac
out=$(mktemp -d)
for p in $1; do node scripts/bench-guitarset.ts "$p" "${2:-play}" "${3:-0}" > "$out/$p.txt" 2>&1 & done
wait; cat "$out"/*.txt; rm -r "$out"
