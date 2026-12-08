"""Import complete GitHub Trending daily snapshots."""
import argparse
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


def string(row, field):
    value = row.get(field)
    if value is None:
        return ""
    if not isinstance(value, str):
        raise ValueError(f"{field} 需要字符串")
    return value


def normalize(payload):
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
        item = {k: string(row, k) for k in ("repo", "language", "description", "architecture", "examples")}
        for field in ("rank", "stars_total", "stars_today"):
            value = row.get(field)
            if value is not None and (type(value) is not int or value < 0):
                raise ValueError(f"{repo} 的 {field} 需要非负整数")
            item[field] = value
        if item["rank"] is None:
            raise ValueError(f"{repo} 缺少排名")
        projects.append(item)
    projects.sort(key=lambda row: row["rank"])
    if [row["rank"] for row in projects] != list(range(1, len(rows) + 1)):
        raise ValueError("排名必须从 1 开始，连续且唯一")
    return stamp.date().isoformat(), {"captured_at": stamp.isoformat(), "scope": SCOPE, "projects": projects}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    commands.add_parser("import").add_argument("json_file", help="完整日榜 JSON 文件，- 表示标准输入")
    commands.add_parser("build", help="检查每日归档数据")
    args = parser.parse_args()
    archive = ROOT / "data"
    if args.action == "import":
        path = Path(args.json_file)
        payload = json.load(sys.stdin) if args.json_file == "-" else json.loads(path.read_bytes())
        day, snapshot = normalize(payload)
        atomic_write(archive / "daily" / (day + ".json"), encode(snapshot))
    else:
        for path in (archive / "daily").glob("*.json"):
            payload = json.loads(path.read_bytes())
            day, normalized = normalize(payload)
            if day != path.stem or normalized != payload:
                raise ValueError(f"每日归档格式无效 {path.name}")
    print("归档校验完成", archive)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, AttributeError, KeyError, TypeError) as exc:
        sys.exit(f"更新失败：{exc}")
