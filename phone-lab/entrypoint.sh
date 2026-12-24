#!/bin/sh
# Writes the settings that depend on .env, then starts Asterisk in the foreground.
set -eu

case "$LAB_IP" in
  127.*) ;;
  0.0.0.0)
    echo "LAB_IP must be one specific address, not 0.0.0.0." >&2
    exit 1 ;;
  *)
    if [ "$PASSWORD_6001" = "learn-6001" ] || [ "$PASSWORD_6002" = "learn-6002" ]; then
      echo "LAB_IP=$LAB_IP is reachable from your network." >&2
      echo "Set your own PASSWORD_6001 and PASSWORD_6002 in .env first." >&2
      exit 1
    fi ;;
esac

# Addresses Asterisk tells phones to use, instead of its private container address.
# "local_net" is only the container itself: Docker makes every phone appear to come
# from its private network, and they must all be treated as outside.
CONTAINER_IP=$(hostname -i | cut -d" " -f1)
cat > /etc/asterisk/pjsip_transports.conf <<CONF
[transport-udp](transport-common)
protocol = udp
local_net = $CONTAINER_IP/32
external_media_address = $LAB_IP
external_signaling_address = $LAB_IP

[transport-tcp](transport-common)
protocol = tcp
local_net = $CONTAINER_IP/32
external_media_address = $LAB_IP
external_signaling_address = $LAB_IP
CONF

: > /etc/asterisk/pjsip_phones.conf
for number in 6001 6002; do
  eval "password=\$PASSWORD_$number"
  cat >> /etc/asterisk/pjsip_phones.conf <<CONF
[$number](phone)
auth = $number
aors = $number

[$number](phone-auth)
username = $number
password = $password

[$number](phone-aor)

CONF
done

# Lets the editor reload the dialplan and follow calls. Port 5038 is not published, so only the
# lab's own containers can reach it.
cat > /etc/asterisk/manager.conf <<CONF
[general]
enabled = yes
port = 5038
bindaddr = 0.0.0.0

[editor]
secret = $AMI_SECRET
read = call,dialplan,dtmf
write = command
CONF

exec asterisk -f -vvv -U asterisk -G asterisk
