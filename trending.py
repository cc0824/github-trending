"""Import complete GitHub Trending daily snapshots and publish an offline index."""
import argparse
import fcntl
import hashlib
import json
import os
import re
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SHANGHAI = timezone(timedelta(hours=8))
SCOPE = "daily/all-languages"


def atomic_write(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temp:
        try:
            temp.write(content)
            temp.flush()
            os.fsync(temp.fileno())
        except BaseException:
            Path(temp.name).unlink()
            raise
    try:
        os.replace(temp.name, path)
    finally:
        Path(temp.name).unlink(missing_ok=True)


def encode(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()


def store_blob(folder, content, suffix):
    key = hashlib.sha256(content).hexdigest()
    target = folder / (key + suffix)
    if not target.exists():
        atomic_write(target, content)
    return key


def string(row, field):
    value = row.get(field)
    if value is None:
        return ""
    if not isinstance(value, str):
        raise ValueError(f"{field} 需要字符串")
    return value


def images(mapping, source, archive):
    result = {}
    if not isinstance(mapping, dict):
        raise ValueError("images 需要图片地址与本地文件名的映射")
    for url, filename in mapping.items():
        path = (source / filename).resolve()
        if source not in path.parents:
            raise ValueError("图片必须位于输入文件所在目录内")
        suffix = path.suffix.lower()
        if suffix not in {".jpg", ".jpeg", ".webp", ".gif", ".png"}:
            raise ValueError(f"不支持的图片格式 {suffix}")
        key = store_blob(archive / "images", path.read_bytes(), suffix)
        result[url] = key + suffix
    return result


def normalize(payload, source, archive):
    if payload.get("scope", SCOPE) != SCOPE or payload.get("complete", True) is not True:
        raise ValueError("需要全语言日榜的完整快照")
    stamp = datetime.fromisoformat(string(payload, "captured_at").replace("Z", "+00:00"))
    if stamp.tzinfo is None:
        raise ValueError("captured_at 必须包含时区")
    stamp = stamp.astimezone(SHANGHAI)
    rows = payload.get("projects")
    if not isinstance(rows, list) or not rows:
        raise ValueError("projects 需要非空数组")
    seen = set()
    projects = []
    for row in rows:
        repo = string(row, "repo")
        if not re.fullmatch(r"[\w-]+/[\w.-]+", repo, re.ASCII) or repo.endswith(("/.", "/..")) or repo.lower() in seen:
            raise ValueError(f"仓库标识无效或重复 {repo}")
        seen.add(repo.lower())
        item = {k: string(row, k) for k in ("repo", "language", "description")}
        for field in ("rank", "stars_total", "stars_today"):
            value = row.get(field)
            if value is not None and (type(value) is not int or value < 0):
                raise ValueError(f"{repo} 的 {field} 需要非负整数")
            item[field] = value
        if item["rank"] is None:
            raise ValueError(f"{repo} 缺少排名")
        detail = {k: string(row, k) for k in ("architecture", "examples", "readme")}
        detail["images"] = images(row.get("images", {}), source, archive)
        item["version"] = store_blob(archive / "details", encode(detail), ".json")
        projects.append(item)
    projects.sort(key=lambda row: row["rank"])
    if [row["rank"] for row in projects] != list(range(1, len(rows) + 1)):
        raise ValueError("排名必须从 1 开始，连续且唯一")
    return stamp.date().isoformat(), {"captured_at": stamp.isoformat(), "scope": SCOPE, "projects": projects}


def publish(archive, incoming=None):
    days = {p.stem: json.loads(p.read_bytes()) for p in sorted((archive / "daily").glob("*.json"))}
    if incoming:
        day, snapshot = incoming
        days[day] = snapshot
    for version in {r["version"] for day in days.values() for r in day["projects"]}:
        if not re.fullmatch("[a-f0-9]{64}", version):
            raise ValueError("无效详情版本")
        content = (archive / "details" / (version + ".json")).read_bytes()
        if hashlib.sha256(content).hexdigest() != version:
            raise ValueError("详情文件校验失败")
        target = archive / "view" / (version + ".js")
        if not target.exists():
            atomic_write(target, b"window.projectDetail=" + content + b";\n")
    if incoming:
        atomic_write(archive / "daily" / (day + ".json"), encode(snapshot))
    atomic_write(archive / "index.js", b"window.snapshots=" + encode(days) + b";\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    commands.add_parser("import").add_argument("json_file", help="完整日榜 JSON 文件，- 表示标准输入")
    commands.add_parser("build", help="从已归档数据重建索引")
    args = parser.parse_args()
    archive = ROOT / "data"
    archive.mkdir(exist_ok=True)
    with (archive / ".lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        incoming = None
        if args.action == "import":
            path = Path(args.json_file).resolve()
            payload = json.load(sys.stdin) if args.json_file == "-" else json.loads(path.read_bytes())
            incoming = normalize(payload, path.parent, archive)
        publish(archive, incoming)
    print("已更新", ROOT / "dashboard.html")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, AttributeError, KeyError, TypeError) as exc:
        sys.exit(f"更新失败：{exc}")
