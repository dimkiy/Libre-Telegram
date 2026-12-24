package org.telegram.messenger;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/** Shared input boundary for local imports and explicit taps on Telegram documents. */
public final class LibrePluginFile {
    private LibrePluginFile() {}
    public static final int MAX_BYTES = 65536;

    public static boolean matches(String name) {
        return name != null && name.toLowerCase(Locale.ROOT).endsWith(".libre.js");
    }

    public static boolean canInspect(String name, long size) {
        if (name == null || size < 1 || size > MAX_BYTES) return false;
        String lower = name.toLowerCase(Locale.ROOT);
        return lower.endsWith(".js") || lower.endsWith(".txt");
    }

    // This is only a routing hint. The usual importer still validates the complete source.
    private static final java.util.regex.Pattern HEADER = java.util.regex.Pattern.compile(
            "\"api\"\\s*:\\s*1\\s*[,}]");
    private static final java.util.regex.Pattern ENTRY = java.util.regex.Pattern.compile(
            "\\bfunction\\s+run\\s*\\(");

    public static boolean looksLikePlugin(String text) {
        String src = text.trim();
        if (src.startsWith("\uFEFF")) src = src.substring(1).trim();
        if (src.startsWith("```") && src.endsWith("```") && src.indexOf('\n') >= 0 && src.indexOf('\n') < src.length()-3)
            src = src.substring(src.indexOf('\n')+1,src.length()-3).trim();
        if (src.startsWith("libre 1\nname ") || src.startsWith("libre 1\r\nname ")) return true;
        if (src.startsWith("{") && src.endsWith("}"))
            return src.contains("\"name\"") && src.matches("(?s).*\"api\"\\s*:\\s*2\\s*[,}].*");
        int end = src.indexOf('\n');
        if (!src.startsWith("// ") || end < 4 || end > 2048) return false;
        String header = src.substring(3,end).trim();
        return header.startsWith("{") && header.endsWith("}") && header.contains("\"name\"")
                && HEADER.matcher(header).find() && ENTRY.matcher(src).find();
    }

    public static String read(InputStream stream) throws IOException {
        if (stream == null) throw new IOException("Файл недоступен");
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        byte[] chunk = new byte[4096];
        int n;
        while ((n = stream.read(chunk)) != -1) {
            if (bytes.size() + n > MAX_BYTES) throw new IllegalArgumentException("Файл больше 64 КБ");
            bytes.write(chunk, 0, n);
        }
        try {
            String src = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes.toByteArray())).toString();
            if (src.trim().isEmpty()) throw new IllegalArgumentException("Файл пуст");
            return src;
        } catch (CharacterCodingException error) {
            throw new IllegalArgumentException("Сохрани плагин в кодировке UTF-8");
        }
    }
}
