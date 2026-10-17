#!/usr/bin/env bash
# ==============================================================================
# luprunner – Automated Runtime & Engines Provisioning Script
# Installs standalone Grafana k6 and Apache JMeter distributions into ./bin
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
BIN_DIR="$ROOT_DIR/bin"

mkdir -p "$BIN_DIR"

JMETER_VERSION="5.6.3"
K6_VERSION="v0.53.0"

echo "=========================================================="
echo "  luprunner Engine & Runtime Provisioning"
echo "  Target directory: $BIN_DIR"
echo "=========================================================="

# ------------------------------------------------------------------------------
# 1. Java Runtime Detection (Required for Apache JMeter)
# ------------------------------------------------------------------------------
echo ""
echo "[1/3] Überprüfe Java Runtime (erforderlich für Apache JMeter)..."
if command -v java >/dev/null 2>&1; then
    JAVA_VER=$(java -version 2>&1 | head -n 1)
    echo "  ✅ Java gefunden: $JAVA_VER"
else
    echo "  ⚠️ WARNUNG: Kein 'java' im PATH gefunden!"
    echo "     Apache JMeter benötigt ein JRE/JDK (>= Java 8, empfohlen Java 11/17/21)."
    echo "     Ubuntu/Debian: sudo apt update && sudo apt install -y openjdk-17-jre-headless"
    echo "     macOS:         brew install openjdk@17"
fi

# ------------------------------------------------------------------------------
# 2. Apache JMeter Installation (v5.6.3)
# ------------------------------------------------------------------------------
echo ""
echo "[2/3] Überprüfe Apache JMeter Installation..."
JMETER_TARGET_DIR="$BIN_DIR/apache-jmeter-${JMETER_VERSION}"

if [ -d "$JMETER_TARGET_DIR" ] && [ -x "$JMETER_TARGET_DIR/bin/jmeter" ]; then
    echo "  ✅ Apache JMeter ${JMETER_VERSION} ist bereits unter $JMETER_TARGET_DIR installiert."
else
    echo "  ⬇️ Lade Apache JMeter ${JMETER_VERSION} herunter..."
    ARCHIVE_URL="https://archive.apache.org/dist/jmeter/binaries/apache-jmeter-${JMETER_VERSION}.tgz"
    TMP_ARCHIVE="/tmp/apache-jmeter-${JMETER_VERSION}.tgz"
    
    curl -fsSL -o "$TMP_ARCHIVE" "$ARCHIVE_URL"
    echo "  📦 Entpacke Apache JMeter nach $BIN_DIR..."
    tar -xzf "$TMP_ARCHIVE" -C "$BIN_DIR"
    rm -f "$TMP_ARCHIVE"
    echo "  ✅ Apache JMeter ${JMETER_VERSION} erfolgreich installiert."
fi

# Launcher sicherstellen & Berechtigungen setzen
if [ -f "$BIN_DIR/jmeter" ]; then
    chmod +x "$BIN_DIR/jmeter"
else
    cat << 'EOF' > "$BIN_DIR/jmeter"
#!/usr/bin/env bash
# ==============================================================================
# luprunner Embedded Apache JMeter Runner
# ==============================================================================
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [ -d "$SCRIPT_DIR/apache-jmeter-5.6.3" ]; then
    JMETER_DIST="$SCRIPT_DIR/apache-jmeter-5.6.3"
elif [ -d "$SCRIPT_DIR/apache-jmeter" ]; then
    JMETER_DIST="$SCRIPT_DIR/apache-jmeter"
else
    JMETER_DIST="$(find "$SCRIPT_DIR" -maxdepth 1 -type d -name "apache-jmeter*" | head -n 1)"
fi

if [ -z "$JMETER_DIST" ] || [ ! -x "$JMETER_DIST/bin/jmeter" ]; then
    echo "[luprunner] FEHLER: Kein Apache JMeter Verzeichnis unter $SCRIPT_DIR gefunden." >&2
    exit 1
fi

export JMETER_HOME="$JMETER_DIST"

if [ -z "$JVM_ARGS" ]; then
    export JVM_ARGS="-Xms512m -Xmx1024m"
fi

exec "$JMETER_DIST/bin/jmeter" "$@"
EOF
    chmod +x "$BIN_DIR/jmeter"
fi

# ------------------------------------------------------------------------------
# 3. Grafana k6 Installation
# ------------------------------------------------------------------------------
echo ""
echo "[3/3] Überprüfe Grafana k6 Binary..."
K6_TARGET_BIN="$BIN_DIR/k6"

if [ -x "$K6_TARGET_BIN" ]; then
    echo "  ✅ k6 Binary ist bereits unter $K6_TARGET_BIN vorhanden."
else
    echo "  🔍 Ermittle Betriebssystem und Architektur für k6..."
    OS="$(uname -s | tr '[:upper:]' '[:lower:]')"
    ARCH="$(uname -m)"

    case "$ARCH" in
        x86_64|amd64)
            K6_ARCH="amd64"
            ;;
        arm64|aarch64)
            K6_ARCH="arm64"
            ;;
        *)
            echo "  ❌ Nicht unterstützte Architektur: $ARCH"
            exit 1
            ;;
    esac

    case "$OS" in
        linux)
            K6_OS="linux"
            ;;
        darwin)
            K6_OS="macos"
            ;;
        *)
            echo "  ❌ Nicht unterstütztes Betriebssystem: $OS"
            exit 1
            ;;
    esac

    K6_FILE="k6-${K6_VERSION}-${K6_OS}-${K6_ARCH}"
    K6_URL="https://github.com/grafana/k6/releases/download/${K6_VERSION}/${K6_FILE}.tar.gz"
    echo "  ⬇️ Lade k6 ($K6_OS $K6_ARCH) von $K6_URL..."
    
    TMP_DIR="$(mktemp -d)"
    curl -fsSL -o "$TMP_DIR/k6.tar.gz" "$K6_URL"
    tar -xzf "$TMP_DIR/k6.tar.gz" -C "$TMP_DIR"
    cp "$TMP_DIR/${K6_FILE}/k6" "$K6_TARGET_BIN"
    chmod +x "$K6_TARGET_BIN"
    rm -rf "$TMP_DIR"
    echo "  ✅ k6 erfolgreich nach $K6_TARGET_BIN installiert."
fi

echo ""
echo "=========================================================="
echo "  Bereitstellung abgeschlossen!"
echo "  - JMeter Launcher: $BIN_DIR/jmeter"
echo "  - JMeter Home:     $JMETER_TARGET_DIR"
echo "  - k6 Binary:       $BIN_DIR/k6"
echo "=========================================================="
