import os, sys, getpass
from pathlib import Path
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

def main(mode):
    key = os.environ.get("IPA_KEY") or (getpass.getpass("IPA_KEY: ") if mode == "decrypt" else "")
    if len(key) != 64:
        raise ValueError("Expected IPA_KEY with 64 hex characters")
    cipher = AESGCM(bytes.fromhex(key))
    ipa = Path("Libre6-unsigned.ipa")
    enc = Path(str(ipa) + ".enc")
    if mode == "encrypt":
        nonce = os.urandom(12)
        enc.write_bytes(nonce + cipher.encrypt(nonce, ipa.read_bytes(), b"Libre6"))
    elif mode == "decrypt":
        data = enc.read_bytes()
        plain = cipher.decrypt(data[:12], data[12:], b"Libre6")
        with ipa.open("xb") as f:
            f.write(plain)
    elif mode != "check":
        raise ValueError(mode)

if __name__ == "__main__":
    main(sys.argv[1])
