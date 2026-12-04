#!/usr/bin/env python3
"""比較最新排定題目與過往各期的部件、組字和分數。"""

import json
from pathlib import Path


PUZZLE_DIR = Path(__file__).resolve().parent


def load_json(filename):
    with (PUZZLE_DIR / filename).open(encoding="utf-8") as file:
        return json.load(file)


def load_puzzle(date):
    data = load_json(f"{date}.json")
    components = {key["comp"] for row in data["keyboardRows"] for key in row}
    # 組字達人以「字、部件數」去重後加總最高總分。
    entries = {(combo["char"], len(combo["parts"])) for combo in data["charCombos"]}
    scores = {}
    for char, points in entries:
        scores[char] = scores.get(char, 0) + points
    return components, scores


def percentage(count, total):
    return f"{count / total:.2%}" if total else "—"


def print_comparison(title, latest_components, latest_scores, past_components, past_chars):
    components = sorted(latest_components & past_components)
    chars = sorted(latest_scores.keys() & past_chars)
    points = sum(latest_scores[char] for char in chars)
    total_points = sum(latest_scores.values())
    print(f"\n{title}")
    print(f"  重複部件 {len(components)} / {len(latest_components)} 個"
          f"（{percentage(len(components), len(latest_components))}）：{'、'.join(components) or '無'}")
    print(f"  重複組字 {len(chars)} / {len(latest_scores)} 個"
          f"（{percentage(len(chars), len(latest_scores))}）：{'、'.join(chars) or '無'}")
    print(f"  重複組字分數 {points} / {total_points} 分（{percentage(points, total_points)}）")


def main():
    dates = sorted(set(load_json("schedule.json")))
    if not dates:
        print("排程沒有題目。")
        return

    latest = dates[-1]
    latest_components, latest_scores = load_puzzle(latest)
    print(f"最新排定題目 {latest}")
    print("分母與重複組字分數均以最新題目為準。")
    if len(dates) == 1:
        print("目前沒有過往題目可比較。")
        return

    all_past_components = set()
    all_past_chars = set()
    for date in reversed(dates[:-1]):
        components, scores = load_puzzle(date)
        print_comparison(date, latest_components, latest_scores, components, scores.keys())
        all_past_components.update(components)
        all_past_chars.update(scores)

    if len(dates) > 2:
        print_comparison("歷期合計（去重）", latest_components, latest_scores,
                         all_past_components, all_past_chars)


if __name__ == "__main__":
    main()
