from pathlib import Path
import json, re, subprocess, os, sys, tempfile, plistlib, zipfile
kit = Path(__file__).resolve().parent
root = Path.cwd()
def edit(path, fn):
    p = Path(path)
    s = p.read_text(encoding="utf8")
    t = fn(s)
    if s == t:
        raise ValueError(path)
    p.write_text(t, encoding="utf8", newline="\n")
def lite(s):
    a=s.index("        let isCapable = cpuCount >= 4")
    b=s.index("    }()", a)
    t=s[a:b].replace("        let isCapable = cpuCount >= 4","")
    t=t.replace(": true",": false").replace(": isCapable",": false")
    assert t.count(": false")==7
    return s[:a]+t+s[b:]
edit("submodules/TelegramUIPreferences/Sources/MediaAutoDownloadSettings.swift",lite)
edit("Telegram/BUILD",lambda s:s.replace("<string>Telegram</string>","<string>Libre</string>"))
edit("build-system/Make/Make.py",lambda s:s.replace("combined_arguments += ['build']", "combined_arguments += ['build', '--//Telegram:disableExtensions', '--//Telegram:disableProvisioningProfiles', '--features=disable_legacy_signing']"))
def unsigned_ios(s):
    block = "if platform_prerequisites.platform.is_device:\n        processor_partials.append(\n            partials.provisioning_profile_partial("
    i = s.index(block)
    assert "profile_artifact = provisioning_profile," in s[i:i+300]
    return s[:i] + s[i:].replace("if platform_prerequisites.platform.is_device:", "if platform_prerequisites.platform.is_device and provisioning_profile:", 1)

edit("build-system/bazel-rules/rules_apple/apple/internal/ios_rules.bzl", unsigned_ios)
edit("submodules/AsyncDisplayKit/BUILD", lambda s:s.replace('"-Werror",', '"-Werror", "-Wno-error=vla-cxx-extension",'))
platforms = {"IOS":"os(iOS)", "OSX":"os(macOS)", "TV":"os(tvOS)", "WATCH":"os(watchOS)", "SIMULATOR":"targetEnvironment(simulator)", "MACCATALYST":"targetEnvironment(macCatalyst)"}
for folder in ("submodules", "Telegram"):
    for src in Path(folder).rglob("*.swift"):
        data = src.read_bytes()
        if b"TARGET_OS_" not in data:
            continue
        code = data.decode("utf8")
        for name, condition in platforms.items():
            code = re.sub(r"(?m)^([ \t]*#(?:if|elseif)[^\n]*?)\bTARGET_OS_" + name + r"\b", lambda m:m[1]+condition, code)
        if code.encode() != data:
            src.write_bytes(code.encode())
if os.uname().machine == "x86_64":
    edit("versions.json", lambda s:s.replace("981f82a470bad1349322b6f51c9c6ffa0aa291dab1014fac411543c12e661dff","2eb68de8c495250dcdce4c9e2e5e4bbc6c5ff95343262568fdd549224c85d635"))
edit("third-party/td/build-td-bazel.sh",lambda s:s.replace('-DCMAKE_TOOLCHAIN_FILE=toolchain.cmake', '-DCMAKE_TOOLCHAIN_FILE=toolchain.cmake -DCMAKE_OSX_ARCHITECTURES=arm64 -DCMAKE_OSX_DEPLOYMENT_TARGET=12.0'))
edit("submodules/Postbox/Sources/FileSize.swift",lambda s:s.replace("public func fileSize(", "@_alwaysEmitIntoClient public func fileSize("))
for rule in list(Path("submodules").rglob("BUILD")) + [Path("Telegram/BUILD")]:
    if b'"-warnings-as-errors",' in rule.read_bytes():
        edit(rule, lambda s:s.replace('"-warnings-as-errors",', ''))
if "--prepare" in sys.argv:
    sys.exit()
for p in Path("Telegram/Telegram-iOS").glob("*.lproj/InfoPlist.strings"):
    enc="utf-16" if p.read_bytes()[:2] in [b'\xff\xfe',b'\xfe\xff'] else "utf-8"
    s=p.read_text(encoding=enc)
    p.write_text(re.sub(r'(CFBundleDisplayName"?\s*=\s*")[^"]*"',r'\g<1>Libre"',s),encoding=enc)
icons=list(Path("Telegram/Telegram-iOS/DefaultAppIcon.xcassets").rglob("*.png"))
assert icons
for p in icons:
    n=int.from_bytes(p.read_bytes()[16:20],"big")
    subprocess.run(["sips","-z",str(n),str(n),str(kit/"icon.png"),"--out",str(p)],check=True)
cfg=json.loads(Path("build-system/template_minimal_development_configuration.json").read_text())
cfg.update(bundle_id="org.dimkiy.libreclassic",api_id=os.environ["TG_API_ID"],api_hash=os.environ["TG_API_HASH"],team_id=os.environ["TEAM_ID"],is_internal_build="false",app_specific_url_scheme="libreclassic")
with tempfile.TemporaryDirectory() as d:
    f=Path(d)/"config.json"
    f.write_text(json.dumps(cfg))
    subprocess.run([sys.executable,"build-system/Make/Make.py","--overrideXcodeVersion","--cacheDir="+str(Path.home()/"libre-cache"),"build","--configurationPath="+str(f),"--xcodeManagedCodesigning","--buildNumber=100001","--configuration=release_arm64"],check=True)
    ipa=Path("bazel-bin/Telegram/Telegram.ipa")
    with zipfile.ZipFile(ipa) as z:
        info=plistlib.loads(z.read("Payload/Telegram.app/Info.plist"))
        assert info["CFBundleDisplayName"]=="Libre" and float(info["MinimumOSVersion"])<=12
    (kit/"Libre6-unsigned.ipa").write_bytes(ipa.read_bytes())
