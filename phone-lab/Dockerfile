FROM alpine:3.23

RUN apk add --no-cache asterisk asterisk-sounds-en

COPY asterisk/ /etc/asterisk/
COPY entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
