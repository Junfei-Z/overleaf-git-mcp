#!/bin/sh

case "$1" in
  *sername*) printf '%s\n' "${OVERLEAF_GIT_USERNAME:-git}" ;;
  *) printf '%s\n' "$OVERLEAF_GIT_TOKEN" ;;
esac
