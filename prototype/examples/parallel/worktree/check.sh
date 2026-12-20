set -eu
case "$1" in
 pricing) if /bin/mkdir first 2>/dev/null; then /bin/sleep 3; fi ;;
 catalog) /bin/sleep 0.4 ;;
 *) exit 1 ;;
esac
