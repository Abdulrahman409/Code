import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { LocalStorage, sha256 } from "@/lib/storage";
import { detectFileType } from "@/lib/storage/file-type";
import { FAKE_IMAGE, HEIC_HEAD, PDF, PNG } from "../support/files";

describe("file type is read from the bytes, not the name", () => {
  it("recognises the accepted formats", () => {
    expect(detectFileType(PDF)?.mime).toBe("application/pdf");
    expect(detectFileType(PNG)?.mime).toBe("image/png");
    expect(detectFileType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...Array(12).fill(0)]))?.ext).toBe(
      "jpg",
    );
    expect(detectFileType(Buffer.from("RIFF\0\0\0\0WEBPVP8 "))?.ext).toBe("webp");
    expect(detectFileType(HEIC_HEAD)?.ext).toBe("heic");
  });

  it("refuses anything else", () => {
    expect(detectFileType(FAKE_IMAGE)).toBeNull();
    expect(detectFileType(Buffer.from("<html><script>alert(1)</script></html>"))).toBeNull();
    expect(detectFileType(Buffer.from("short"))).toBeNull();
  });
});

describe("local storage driver", () => {
  let root: string;
  afterAll(async () => root && rm(root, { recursive: true, force: true }));

  it("stores and reads back a file under its key", async () => {
    root = await mkdtemp(path.join(tmpdir(), "storage-test-"));
    const storage = new LocalStorage(root);
    await storage.put("org/o1/assets/a1/f1.png", PNG);
    const back = await storage.get("org/o1/assets/a1/f1.png");
    expect(back && sha256(back)).toBe(sha256(PNG));
    expect(await readdir(path.join(root, "org/o1/assets/a1"))).toEqual(["f1.png"]);
    expect(await storage.get("org/o1/assets/a1/missing.png")).toBeNull();
  });

  it("refuses keys that could leave the storage folder", async () => {
    const storage = new LocalStorage(root);
    for (const key of ["../etc/passwd", "/etc/passwd", "org/../../x", "org//x", "org/./x", ""]) {
      await expect(storage.put(key, PNG), key).rejects.toThrow(/Invalid storage key/);
      await expect(storage.get(key), key).rejects.toThrow(/Invalid storage key/);
    }
  });
});
