import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const workspace = fileURLToPath(new URL("../../", import.meta.url))
const target = join(workspace, ".agents", "skills")
const catalog = JSON.parse(readFileSync(new URL("../skills/catalog.json", import.meta.url), "utf8"))
const mode = process.argv[2] ?? "validate"
if (!["install", "update", "validate"].includes(mode)) throw new Error("Use install, update o validate")
const cache = process.env.MOTOMAS_SKILL_CACHE ?? mkdtempSync(join(tmpdir(), "motomas-skill-"))
const names = ["corey", "analyzer", "insight"]

function git(folder, args) {
  const result = spawnSync("git", ["-C", folder, ...args], { encoding: "utf8" })
  if (result.status !== 0) throw new Error("Git: " + args[0] + " " + result.stderr)
  return result.stdout
}

function digest(path) {
  const hash = createHash("sha256")
  const list = readdirSync(path, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name !== ".motomas-source.json")
    .map((entry) => join(entry.parentPath, entry.name)).sort()
  for (const file of list) hash.update(file.slice(path.length)).update(readFileSync(file))
  return hash.digest("hex")
}

function copyDocs(source, destination) {
  mkdirSync(destination, { recursive: true })
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    const from = join(source, entry.name)
    const to = join(destination, entry.name)
    if (entry.isDirectory() && ["references", "examples"].includes(entry.name)) copyDocs(from, to)
    if (entry.isFile() && /\.(md|json|csv)$/i.test(entry.name)) writeFileSync(to, readFileSync(from), { flag: "wx" })
  }
}

for (const [index, upstream] of catalog.entries()) {
  const folder = join(cache, names[index])
  if (mode !== "validate") {
    if (!existsSync(folder)) {
      mkdirSync(folder, { recursive: true })
      git(folder, ["init", "-q"])
      git(folder, ["fetch", "-q", "--depth", "1", "https://github.com/" + upstream.repo + ".git", upstream.commit])
      git(folder, ["checkout", "-q", "--detach", "FETCH_HEAD"])
    }
    if (git(folder, ["rev-parse", "HEAD"]).trim() !== upstream.commit || git(folder, ["status", "--porcelain"]).trim()) {
      throw new Error("Caché local no coincide con la revisión fijada: " + upstream.repo)
    }
  }
  for (const skill of upstream.skills) {
    const path = join(target, skill.name)
    const stamp = join(path, ".motomas-source.json")
    if (!existsSync(path)) {
      if (mode === "validate") throw new Error("Falta " + skill.name)
      copyDocs(join(folder, skill.path), path)
      writeFileSync(join(path, "LICENSE"), readFileSync(join(folder, "LICENSE")), { flag: "wx" })
      writeFileSync(stamp, JSON.stringify({ repo: upstream.repo, commit: upstream.commit, digest: digest(path) }) + "\n", { flag: "wx" })
    }
    if (!existsSync(stamp)) throw new Error("Carpeta preexistente sin procedencia MotoMas: " + path)
    const installed = JSON.parse(readFileSync(stamp, "utf8"))
    if (installed.repo !== upstream.repo || installed.digest !== digest(path)) throw new Error("Skill modificada: " + path)
    if (installed.commit !== upstream.commit) {
      throw new Error("Instale el nuevo catálogo desde un worktree limpio; conserve la instalación anterior como respaldo.")
    }
    const header = readFileSync(join(path, "SKILL.md"), "utf8").split(/\r?\n---/)[0]
    if (!header.startsWith("---") || !header.includes("\nname: " + skill.name) || !header.includes("\ndescription:")) {
      throw new Error("Metadatos incompatibles: " + skill.name)
    }
    console.log(skill.name + " " + upstream.commit.slice(0, 8))
  }
}
