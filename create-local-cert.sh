#!/bin/sh
set -eu

if [ "$#" -lt 1 ]; then
  echo "Usage: $0 <laptop-ip-or-local-hostname> [additional-hostname ...]" >&2
  exit 2
fi

command -v openssl >/dev/null 2>&1 || {
  echo "openssl is required" >&2
  exit 1
}

mkdir -p certs cert-transfer
umask 077
tmpdir=$(mktemp -d certs/.cert-work.XXXXXX)
trap 'rm -rf "$tmpdir"' EXIT HUP INT TERM

san=""
for name in "$@"; do
  case "$name" in
    *[!0-9.]* ) san="${san:+$san,}DNS:$name" ;;
    * ) san="${san:+$san,}IP:$name" ;;
  esac
done

cat > "$tmpdir/ca.cnf" <<'EOF'
[req]
distinguished_name = dn
prompt = no
x509_extensions = v3_ca
[dn]
CN = Local Sports Camera POC Root CA
[v3_ca]
basicConstraints = critical,CA:TRUE,pathlen:0
keyUsage = critical,keyCertSign,cRLSign
subjectKeyIdentifier = hash
EOF

cat > "$tmpdir/server.cnf" <<EOF
[req]
distinguished_name = dn
prompt = no
req_extensions = server_ext
[dn]
CN = $1
[server_ext]
subjectAltName = $san
EOF

cat > "$tmpdir/extensions.cnf" <<EOF
basicConstraints = critical,CA:FALSE
keyUsage = critical,digitalSignature,keyEncipherment
extendedKeyUsage = serverAuth
subjectAltName = $san
subjectKeyIdentifier = hash
authorityKeyIdentifier = keyid,issuer
EOF

openssl genrsa -out certs/rootCA.key 3072
openssl req -x509 -new -nodes -key certs/rootCA.key \
  -sha256 -days 3650 -out certs/rootCA.crt -config "$tmpdir/ca.cnf"
openssl genrsa -out certs/server.key 2048
openssl req -new -key certs/server.key -out "$tmpdir/server.csr" \
  -config "$tmpdir/server.cnf"
openssl x509 -req -in "$tmpdir/server.csr" -CA certs/rootCA.crt \
  -CAkey certs/rootCA.key -CAcreateserial -out certs/server.crt \
  -days 825 -sha256 -extfile "$tmpdir/extensions.cnf"
chmod 600 certs/rootCA.key certs/server.key
chmod 644 certs/rootCA.crt certs/server.crt
openssl x509 -in certs/rootCA.crt -outform DER -out cert-transfer/rootCA.cer
chmod 644 cert-transfer/rootCA.cer

echo "Created certs/rootCA.crt and certs/server.crt for: $*"
echo "Install and trust cert-transfer/rootCA.cer on each phone before opening the HTTPS URL."
