import org.telegram.messenger.LibrePluginFile;
import java.io.*;
import java.nio.file.*;

public class LibrePluginFileTest {
    static void expect(boolean value) {
        if(!value) throw new AssertionError();
    }
    static void invalid(byte[] bytes) throws IOException {
        try {
            LibrePluginFile.read(new ByteArrayInputStream(bytes));
            throw new AssertionError("Unexpected success");
        } catch (IllegalArgumentException ok) { }
    }
    public static void main(String[] args) throws Exception {
        expect(LibrePluginFile.matches("plugin.SantaGift.libre.js"));
        expect(LibrePluginFile.matches("Game.LIBRE.JS"));
        for(String s : new String[]{null, "game.js","game.libre.js.txt","game.libre.jsx","game.libre.js.zip","game.json"})
            expect(!LibrePluginFile.matches(s));
        invalid(new byte[0]);
        invalid(new byte[]{(byte)0xc3,40});
        invalid(new byte[65537]);
        byte[] limit = new byte[65536];
        java.util.Arrays.fill(limit,(byte)'x');
        expect(LibrePluginFile.read(new ByteArrayInputStream(limit)).length()==65536);
        expect(LibrePluginFile.canInspect("SantaGift.TXT",3237));
        expect(LibrePluginFile.canInspect("SantaGift.js",3237));
        expect(!LibrePluginFile.canInspect("document.txt",65537));
        expect(!LibrePluginFile.canInspect("document.txt.exe",17));
        expect(!LibrePluginFile.looksLikePlugin("ordinary text"));
        expect(!LibrePluginFile.looksLikePlugin("function run(){return 1}"));
        expect(!LibrePluginFile.looksLikePlugin("// {\"api\":1,\"name\":\"foo\"}\nconsole.log(1);"));
        expect(LibrePluginFile.looksLikePlugin("{\"name\":\"Demo\",\"api\":2}"));
        expect(LibrePluginFile.looksLikePlugin("libre 1\nname test\nclock"));
        for(String file: args){
            Path p=Paths.get(file);
            expect(LibrePluginFile.canInspect(p.getFileName().toString(),Files.size(p)));
            try(InputStream in=Files.newInputStream(p)){
                String code=LibrePluginFile.read(in);
                expect(code.startsWith("// {") && code.contains("function run(") && code.equals(Files.readString(p)));
                expect(LibrePluginFile.looksLikePlugin(code));
                expect(LibrePluginFile.looksLikePlugin("\uFEFF"+code));
                System.out.println(p.getFileName()+" read without executing: "+code.length()+" characters");
            }
        }
        System.out.println("PASS");
    }
}
