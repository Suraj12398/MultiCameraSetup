import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
export async function readJson(filePath, fallback) {
    try {
        return JSON.parse(await readFile(filePath, "utf8"));
    }
    catch (error) {
        if (error.code === "ENOENT")
            return fallback;
        throw error;
    }
}
export async function writeJsonAtomic(filePath, value) {
    await mkdir(dirname(filePath), { recursive: true });
    const temporary = join(dirname(filePath), `.${Date.now()}-${process.pid}.tmp`);
    await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
    await rename(temporary, filePath);
}
//# sourceMappingURL=json-file.js.map