package luprunner.tdm

import java.net.Socket
import java.net.URI
import java.io.InputStream
import java.io.OutputStream
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.ByteArrayOutputStream
import java.nio.charset.StandardCharsets

/**
 * luprunner TDM Client für Apache JMeter (JSR223 Groovy)
 * 
 * Generischer, hocheffizienter Redis-Client ohne externe Bibliotheken.
 * Kommuniziert direkt über das binäre Redis-RESP-Protokoll mit Sub-Millisekunden-Latenz.
 * 
 * Features:
 *   - Lifecycle: connect() in setUp / Init, disconnect() in tearDown
 *   - Lesend: Dynamische Spaltenliste & beliebige Reihenfolge
 *   - Batching: getRecords(pool, cols, 10) liefert eine Liste von Maps
 *   - Schreibend: writeValue() und writeRecord() (Chaining)
 *   - JMeter-Integration: Einfaches Binden an vars.put() via injectVars()
 *   - getOrCreate(vars): Automatisches VU-weites Caching
 */
class TdmClient implements AutoCloseable {

    private String host
    private int port
    private Socket socket
    private InputStream input
    private OutputStream output
    private Random random = new Random()
    private int defaultBatchSize = 10
    private Map<String, Map<String, List<String>>> columnBuffers = [:]

    TdmClient(String hostOrUrl = "localhost", int port = 6380, int defaultBatchSize = 10) {
        this.defaultBatchSize = Math.max(1, defaultBatchSize)
        String envUrl = System.getenv("LUP_REDIS_URL")
        String target = envUrl ?: (hostOrUrl ?: "localhost")

        if (target.startsWith("redis://") || target.startsWith("rediss://")) {
            try {
                URI uri = new URI(target)
                this.host = uri.getHost() ?: "localhost"
                this.port = uri.getPort() > 0 ? uri.getPort() : 6380
            } catch (Exception ignored) {
                this.host = "localhost"
                this.port = 6380
            }
        } else {
            this.host = System.getenv("LUP_REDIS_HOST") ?: (hostOrUrl ?: "localhost")
            String envPort = System.getenv("LUP_REDIS_PORT")
            this.port = envPort ? Integer.parseInt(envPort) : (port > 0 ? port : 6380)
        }
    }

    /**
     * Prüft, ob der Socket aktiv und verbunden ist.
     */
    boolean isConnected() {
        return socket != null && !socket.isClosed() && socket.isConnected()
    }

    /**
     * JMeter-Helfer: Holt eine bestehende Verbindung aus vars/props oder erstellt
     * und verbindet sie automatisch pro VU-Thread.
     */
    static TdmClient getOrCreate(Object jmeterContext, String hostOrUrl = null, int port = 0) {
        if (jmeterContext != null) {
            try {
                Object existing = null
                if (jmeterContext.respondsTo("getObject", String)) {
                    existing = jmeterContext.getObject("luprunner_tdm")
                } else if (jmeterContext.respondsTo("get", Object)) {
                    existing = jmeterContext.get("luprunner_tdm")
                }
                if (existing instanceof TdmClient && ((TdmClient) existing).isConnected()) {
                    return (TdmClient) existing
                }
            } catch (Exception ignored) {}
        }

        TdmClient client = new TdmClient(hostOrUrl ?: "localhost", port > 0 ? port : 6380)
        client.connect()

        if (jmeterContext != null) {
            try {
                if (jmeterContext.respondsTo("putObject", String, Object)) {
                    jmeterContext.putObject("luprunner_tdm", client)
                } else if (jmeterContext.respondsTo("put", Object, Object)) {
                    jmeterContext.put("luprunner_tdm", client)
                }
            } catch (Exception ignored) {}
        }
        return client
    }

    /**
     * Schließt die gecachte Verbindung aus vars/props (z. B. in tearDown).
     */
    static void closeFrom(Object jmeterContext) {
        if (jmeterContext == null) return
        try {
            Object existing = null
            if (jmeterContext.respondsTo("getObject", String)) {
                existing = jmeterContext.getObject("luprunner_tdm")
            } else if (jmeterContext.respondsTo("get", Object)) {
                existing = jmeterContext.get("luprunner_tdm")
            }
            if (existing instanceof TdmClient) {
                ((TdmClient) existing).disconnect()
            }
        } catch (Exception ignored) {}
    }

    /**
     * Injiziert die Spaltenwerte eines Datensatzes direkt in JMeter-Variablen (vars.put),
     * sodass sie unmittelbar in Samplern als ${spaltenname} verwendet werden können.
     */
    void injectVars(Object jmeterVars, Map<String, ?> record) {
        if (jmeterVars == null || record == null) return
        record.each { k, v ->
            if (k != null) {
                try {
                    jmeterVars.put(k.toString(), v != null ? v.toString() : "")
                } catch (Exception ignored) {}
            }
        }
    }

    /**
     * Stellt die Verbindung zur Prod-Redis-Instanz her.
     */
    synchronized TdmClient connect() {
        if (socket == null || socket.isClosed() || !socket.isConnected()) {
            socket = new Socket(host, port)
            socket.setTcpNoDelay(true)
            socket.setSoTimeout(5000)
            input = new BufferedInputStream(socket.getInputStream(), 32768)
            output = new BufferedOutputStream(socket.getOutputStream(), 32768)
        }
        return this
    }

    /**
     * Trennt die Verbindung sauber.
     */
    synchronized void disconnect() {
        try {
            columnBuffers.clear()
            if (socket != null && !socket.isClosed()) {
                socket.close()
            }
        } catch (Exception ignored) {}
        socket = null
        input = null
        output = null
    }

    @Override
    void close() {
        disconnect()
    }

    /**
     * Setzt den lokalen Spalten-Buffer zurück.
     */
    synchronized void clearBuffer(String poolName = null, String colName = null) {
        if (!poolName) {
            columnBuffers.clear()
        } else if (!colName) {
            columnBuffers.remove(poolName)
        } else if (columnBuffers[poolName]) {
            columnBuffers[poolName].remove(colName)
        }
    }

    /**
     * Erzeugt einen 'vars' Bindungs-Container für den Pool.
     * vars.SPALTE -> Wert bleibt für diesen Thread/Durchlauf stabil.
     * vars.next.SPALTE -> Holt bei jedem Zugriff sofort den nächsten Wert.
     */
    Object bind(String poolName, int batchSize = 0) {
        int effectiveBatch = batchSize > 0 ? batchSize : defaultBatchSize
        return new TdmVarsProxy(this, poolName, effectiveBatch)
    }

    // ==========================================
    // 1. LESENDER ZUGRIFF (Spalten-Buffer & Prefetching)
    // ==========================================

    /**
     * Holt den nächsten Wert für eine Spalte aus dem lokalen Buffer.
     * Ist der Buffer leer, wird ein neuer Batch von batchSize Werten genau für diese
     * Spalte aus Redis nachgeladen.
     */
    synchronized String getNextValue(String poolName, String colName, int batchSize = 0) {
        if (!socket || socket.isClosed()) connect()
        if (!columnBuffers.containsKey(poolName)) {
            columnBuffers[poolName] = [:]
        }
        List<String> colBuf = columnBuffers[poolName][colName]
        if (!colBuf || colBuf.isEmpty()) {
            int fetchCount = batchSize > 0 ? batchSize : defaultBatchSize
            colBuf = fetchColumnBatch(poolName, colName, fetchCount)
            columnBuffers[poolName][colName] = colBuf
        }
        return (colBuf && !colBuf.isEmpty()) ? colBuf.remove(0) : ""
    }

    /**
     * Liest einen einzelnen Record mit beliebigen Spalten.
     * Liefert eine Map { col: wert }, die EXAKT die im Aufruf geforderten Spalten enthält.
     * Nur Spalten mit leerem Buffer holen einen neuen Batch aus Redis.
     * Andere Spalten-Buffer bleiben unberührt; nicht mehr abgerufene Spalten verfallen am Ende.
     * 
     * @param poolName Name des Testdaten-Pools
     * @param columnNames Liste von Spalten (z. B. ['col1', 'col2', 'col5'])
     * @param batchSize Optionale Batch-Größe für Nachholen bei leerem Buffer (Standard: 10)
     * @return Map mit genau den angeforderten Spalten -> Werte
     */
    synchronized Map<String, String> getRecord(String poolName, List<String> columnNames, int batchSize = 0) {
        if (!columnNames) return [:]
        Map<String, String> record = [:]
        for (String colName : columnNames) {
            record[colName] = getNextValue(poolName, colName, batchSize)
        }
        return record
    }

    /**
     * Liest mehrere logische Records.
     * @param poolName Name des Testdaten-Pools
     * @param columnNames Beliebige Spalten in beliebiger Reihenfolge
     * @param count Anzahl gewünschter Records
     * @param batchSize Batch-Größe für das Nachholen
     * @return Liste von Maps mit den Spaltenwerten
     */
    synchronized List<Map<String, String>> getRecords(String poolName, List<String> columnNames, int count = 1, int batchSize = 0) {
        if (!columnNames) return []
        int num = Math.max(1, count)
        int effectiveBatch = batchSize > 0 ? Math.max(num, batchSize) : Math.max(num, defaultBatchSize)
        List<Map<String, String>> records = []
        for (int i = 0; i < num; i++) {
            records.add(getRecord(poolName, columnNames, effectiveBatch))
        }
        return records
    }

    /**
     * Holt einen Batch von Werten für eine einzelne Spalte direkt aus Redis.
     */
    private List<String> fetchColumnBatch(String poolName, String colName, int batchSize = 10) {
        int count = Math.max(1, batchSize)
        List<String> values = []
        String uniqueKey = "prod:pool:${poolName}:col:${colName}:unique"
        String reusableKey = "prod:pool:${poolName}:col:${colName}:reusable"
        String seqKey = "prod:pool:${poolName}:col:${colName}:seq"
        String luaKey = "prod:pool:${poolName}:col:${colName}:lua"

        // 1. UNIQUE: Per LPOP atomar konsumieren
        Object lenObj = sendCommand("LLEN", uniqueKey)
        long uLen = lenObj instanceof Long ? (Long) lenObj : 0L
        if (uLen > 0L) {
            for (int i = 0; i < count; i++) {
                Object val = sendCommand("LPOP", uniqueKey)
                if (val == null || val == "") {
                    if (values.isEmpty()) {
                        throw new IllegalStateException("[TDM] Testdaten-Pool '${poolName}' erschöpft: Spalte '${colName}' ist leer.")
                    }
                    break
                }
                values.add(val.toString())
            }
            return values
        }

        // 2. REUSABLE: Wiederverwendbare Daten per LINDEX holen
        Object rLenObj = sendCommand("LLEN", reusableKey)
        long rLen = rLenObj instanceof Long ? (Long) rLenObj : 0L
        if (rLen > 0L) {
            for (int i = 0; i < count; i++) {
                int randIdx = random.nextInt((int) rLen)
                Object val = sendCommand("LINDEX", reusableKey, String.valueOf(randIdx))
                values.add(val != null ? val.toString() : "")
            }
            return values
        }

        // 3. VIRTUELLE SEQUENZ: Atomare Reservierung per INCRBY
        Object seqExists = sendCommand("EXISTS", seqKey)
        if (seqExists == 1L) {
            Object endValObj = sendCommand("INCRBY", seqKey, String.valueOf(count))
            long endVal = (endValObj instanceof Long) ? (Long) endValObj : Long.parseLong(endValObj.toString())
            long startVal = endVal - count + 1
            for (long v = startVal; v <= endVal; v++) {
                values.add(String.valueOf(v))
            }
            return values
        }

        // 4. VIRTUELLES LUA-SKRIPT: Direkt in Redis auswerten
        Object luaScript = sendCommand("GET", luaKey)
        if (luaScript != null && luaScript.toString().trim() != "") {
            for (int i = 0; i < count; i++) {
                try {
                    Object val = sendCommand("EVAL", luaScript.toString(), "0")
                    values.add(val != null ? val.toString() : "")
                } catch (Exception ex) {
                    values.add("ERR_LUA: " + ex.message)
                }
            }
            return values
        }

        // 5. Fallback für noch leere Spalten
        for (int i = 0; i < count; i++) {
            values.add("")
        }
        return values
    }

    // ==========================================
    // 2. SCHREIBENDER ZUGRIFF (Rückspeicherung)
    // ==========================================

    /**
     * Schreibt einen Wert in eine bestimmte Spalte zurück.
     * @param poolName Name des Testdaten-Pools
     * @param columnName Zielspalte
     * @param value Zu speichernder Wert
     * @param mode 'append' (RPUSH, Standard) oder 'prepend' (LPUSH)
     * @return Neue Länge der Spalte in Redis
     */
    synchronized long writeValue(String poolName, String columnName, Object value, String mode = "append") {
        if (!socket || socket.isClosed()) connect()
        String valStr = value != null ? value.toString() : ""

        String targetKey = "prod:pool:${poolName}:col:${columnName}:unique"
        Object rExists = sendCommand("EXISTS", "prod:pool:${poolName}:col:${columnName}:reusable")
        if (rExists == 1L) {
            targetKey = "prod:pool:${poolName}:col:${columnName}:reusable"
        }

        String cmd = (mode?.toLowerCase() == "prepend") ? "LPUSH" : "RPUSH"
        Object res = sendCommand(cmd, targetKey, valStr)
        return (res instanceof Long) ? (Long) res : 0L
    }

    /**
     * Schreibt eine ganze Map von Spaltenwerten zurück.
     * @param poolName Name des Testdaten-Pools
     * @param recordMap Map mit { spalte: wert, ... }
     * @param mode 'append' oder 'prepend'
     */
    synchronized void writeRecord(String poolName, Map<String, Object> recordMap, String mode = "append") {
        if (!recordMap) return
        recordMap.each { col, val ->
            writeValue(poolName, col, val, mode)
        }
    }

    // ==========================================
    // 3. BINÄRES REDIS RESP PROTOKOLL ENGINE
    // ==========================================

    private Object sendCommand(String cmd, String... args) {
        StringBuilder sb = new StringBuilder()
        int totalArgs = 1 + (args ? args.length : 0)
        sb.append("*").append(totalArgs).append("\r\n")

        byte[] cmdBytes = cmd.getBytes(StandardCharsets.UTF_8)
        sb.append("$").append(cmdBytes.length).append("\r\n").append(cmd).append("\r\n")

        if (args) {
            for (String arg : args) {
                byte[] b = (arg != null ? arg : "").getBytes(StandardCharsets.UTF_8)
                sb.append("$").append(b.length).append("\r\n").append(arg != null ? arg : "").append("\r\n")
            }
        }

        output.write(sb.toString().getBytes(StandardCharsets.UTF_8))
        output.flush()

        return readResponse()
    }

    private Object readResponse() {
        int b = input.read()
        if (b == -1) throw new IOException("[TDM] Verbindung zu Redis verloren.")

        char prefix = (char) b
        if (prefix == '+' as char) {
            return readLine()
        } else if (prefix == '-' as char) {
            String err = readLine()
            throw new RuntimeException("[Redis Error] " + err)
        } else if (prefix == ':' as char) {
            return Long.parseLong(readLine())
        } else if (prefix == '$' as char) {
            int len = Integer.parseInt(readLine())
            if (len == -1) return null

            byte[] data = new byte[len]
            int read = 0
            while (read < len) {
                int r = input.read(data, read, len - read)
                if (r == -1) break
                read += r
            }
            input.read(); input.read() // CRLF überspringen
            return new String(data, StandardCharsets.UTF_8)
        } else if (prefix == '*' as char) {
            int count = Integer.parseInt(readLine())
            if (count == -1) return null
            List list = []
            for (int i = 0; i < count; i++) {
                list.add(readResponse())
            }
            return list
        } else {
            throw new IOException("[TDM] Unerwartetes RESP-Präfix: " + prefix)
        }
    }

    private String readLine() {
        ByteArrayOutputStream baos = new ByteArrayOutputStream()
        int prev = -1
        while (true) {
            int cur = input.read()
            if (cur == -1) break
            if (prev == '\r' as char && cur == '\n' as char) {
                break
            }
            if (prev != -1 && prev != '\r' as char) {
                baos.write(prev)
            }
            prev = cur
        }
        return baos.toString(StandardCharsets.UTF_8.name())
    }
}

/**
 * Dynamischer Vars-Proxy für Groovy / JMeter
 */
class TdmVarsProxy extends GroovyObjectSupport {
    private TdmClient client
    private String poolName
    private int batchSize
    private Map<String, String> iterationCache = [:]
    private Object nextProxy

    TdmVarsProxy(TdmClient client, String poolName, int batchSize) {
        this.client = client
        this.poolName = poolName
        this.batchSize = batchSize
        this.nextProxy = new GroovyObjectSupport() {
            @Override
            Object getProperty(String name) {
                return client.getNextValue(poolName, name, batchSize)
            }
        }
    }

    Object getNext() {
        return nextProxy
    }

    @Override
    Object getProperty(String name) {
        if (name == "next") return nextProxy
        String key = name.toLowerCase()
        if (!iterationCache.containsKey(key)) {
            iterationCache[key] = client.getNextValue(poolName, name, batchSize)
        }
        return iterationCache[key]
    }
}

// Ermöglicht direkte Skript-Auswertung via evaluate(new File(".../TdmClient.groovy"))
return TdmClient.class
