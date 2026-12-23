#!/usr/bin/env bash
# Decides who can use the development database. Each person gets their own key.
# Usage: sudo ./dev-access.sh add <name> | remove <name> | list
set -euo pipefail
cd "$(dirname "$0")"

user=dbtunnel
port=5434
keys="/home/$user/.ssh/authorized_keys"
config=/etc/ssh/sshd_config.d/00-infinity-dbtunnel.conf

[ "$(id -u)" = 0 ] || { echo "Run with sudo." >&2; exit 1; }
action="${1:-}"
name="${2:-}"
if [ "$action" != list ] && ! [[ "$name" =~ ^[a-z0-9-]+$ ]]; then
  echo "Usage: sudo ./dev-access.sh add <name> | remove <name> | list   (name: a-z, 0-9, -)" >&2
  exit 1
fi

# A user that can only reach the development database: no terminal, files or password login.
create_user() {
  id "$user" >/dev/null 2>&1 || useradd --create-home --shell /usr/sbin/nologin "$user"
  # Owned by root, so the user cannot change their own access.
  install -d -o root -g root -m 755 "/home/$user" "/home/$user/.ssh"
  [ -f "$keys" ] || install -o root -g root -m 644 /dev/null "$keys"

  [ -f "$config" ] && return
  cat > "$config" <<CONF
Match User $user
    AuthenticationMethods publickey
    AllowTcpForwarding local
    PermitOpen 127.0.0.1:$port
    AllowStreamLocalForwarding no
    AllowAgentForwarding no
    X11Forwarding no
    PermitTunnel no
    PermitTTY no
    MaxSessions 0
    ForceCommand /usr/sbin/nologin
CONF
  # Undo if anything is wrong, so normal SSH login is never affected.
  local result
  result="$(sshd -t && sshd -T -C "user=$user,host=localhost,addr=127.0.0.1")" || result=
  if ! grep -qi "^permitopen 127.0.0.1:$port$" <<< "$result"; then
    rm -f "$config"
    echo "The SSH settings were not accepted. Nothing was changed." >&2
    exit 1
  fi
  systemctl reload ssh
}

setting() { grep "^$1=" .env | cut -d= -f2-; }

case "$action" in
  add)
    [ -n "$(setting DEV_DB_PASSWORD)" ] || { echo "Set DEV_DB_PASSWORD in deploy/.env first." >&2; exit 1; }
    create_user
    if grep -q " infinity-dev:$name\$" "$keys"; then
      echo "$name already has access. Remove it first to make a new key." >&2
      exit 1
    fi
    settings="$(sshd -T)"
    ssh_port="$(awk '$1 == "port" && !n++ { print $2 }' <<< "$settings")"
    folder="$(mktemp -d)"
    trap 'rm -rf "$folder"' EXIT
    ssh-keygen -q -t ed25519 -N '' -C "infinity-dev:$name" -f "$folder/key"
    echo "restrict,port-forwarding,permitopen=\"127.0.0.1:$port\" $(cat "$folder/key.pub")" >> "$keys"
    cat <<OUT

Access added for $name. Send these lines to them privately, for backend/.env:

DATABASE_URL=postgresql://infinity_dev:$(setting DEV_DB_PASSWORD)@127.0.0.1:$port/infinity_dev
DB_TUNNEL=ssh://$user@$(setting DOMAIN):$ssh_port
DB_TUNNEL_HOST_KEY=$(ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub | awk '{ print $2 }')
DB_TUNNEL_KEY=$(base64 -w0 "$folder/key")

OUT
    ;;
  remove)
    grep -q " infinity-dev:$name\$" "$keys" 2>/dev/null || { echo "$name has no access." >&2; exit 1; }
    sed -i "/ infinity-dev:$name\$/d" "$keys"
    pkill -u "$user" || true # closes open tunnels; the others reconnect by themselves
    echo "Access removed for $name."
    ;;
  list)
    [ -f "$keys" ] && grep -oP ' infinity-dev:\K.*' "$keys" || echo "Nobody has access yet."
    ;;
  *)
    echo "Usage: sudo ./dev-access.sh add <name> | remove <name> | list" >&2
    exit 1
    ;;
esac
