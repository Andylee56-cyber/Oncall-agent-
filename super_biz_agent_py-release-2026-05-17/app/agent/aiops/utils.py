"""
AIOps Agent 通用工具函数
"""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any, Dict, List, MutableMapping


def format_tools_description(tools: List) -> str:
    """格式化工具列表为描述文本"""
    tool_descriptions = []
    for tool in tools:
        if hasattr(tool, "name") and hasattr(tool, "description"):
            tool_descriptions.append(f"- {tool.name}: {tool.description}")
    return "\n".join(tool_descriptions)


_TIME_KEYS = {
    "start_time",
    "end_time",
    "from_time",
    "to_time",
    "begin_time",
    "timestamp",
    "start",
    "end",
}


def _parse_time_value(value: Any) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, (int, float)):
        # 兼容秒/毫秒时间戳
        ts = float(value)
        if ts > 1e12:
            ts = ts / 1000.0
        try:
            return datetime.fromtimestamp(ts)
        except (OverflowError, OSError, ValueError):
            return None
    if isinstance(value, str):
        text = value.strip()
        if not text:
            return None
        if text.isdigit():
            return _parse_time_value(int(text))
        for fmt in (
            "%Y-%m-%d %H:%M:%S",
            "%Y-%m-%dT%H:%M:%S",
            "%Y-%m-%dT%H:%M:%SZ",
            "%Y/%m/%d %H:%M:%S",
        ):
            try:
                return datetime.strptime(text.replace("Z", ""), fmt.replace("Z", ""))
            except ValueError:
                continue
        try:
            return datetime.fromisoformat(text.replace("Z", ""))
        except ValueError:
            return None
    return None


def validate_and_normalize_tool_args(args: MutableMapping[str, Any]) -> Dict[str, Any]:
    """校验并规范化工具时间参数，避免非法时间戳导致排查失败。

    规则：
    - 可解析的时间字段统一为 `%Y-%m-%d %H:%M:%S`
    - 若仅有 end/start 之一，用 15 分钟窗口补全另一端
    - 若 start > end，自动交换
    """
    normalized = dict(args)
    parsed: Dict[str, datetime] = {}
    for key in list(normalized.keys()):
        if key not in _TIME_KEYS:
            continue
        dt = _parse_time_value(normalized.get(key))
        if dt is None:
            # 非法值直接删除，避免下游失败
            normalized.pop(key, None)
            continue
        parsed[key] = dt
        normalized[key] = dt.strftime("%Y-%m-%d %H:%M:%S")

    start_key = next((k for k in ("start_time", "from_time", "begin_time", "start") if k in parsed), None)
    end_key = next((k for k in ("end_time", "to_time", "end", "timestamp") if k in parsed), None)

    if start_key and not end_key:
        end_dt = parsed[start_key] + timedelta(minutes=15)
        normalized["end_time"] = end_dt.strftime("%Y-%m-%d %H:%M:%S")
    elif end_key and not start_key:
        start_dt = parsed[end_key] - timedelta(minutes=15)
        normalized["start_time"] = start_dt.strftime("%Y-%m-%d %H:%M:%S")
    elif start_key and end_key and parsed[start_key] > parsed[end_key]:
        normalized[start_key], normalized[end_key] = (
            parsed[end_key].strftime("%Y-%m-%d %H:%M:%S"),
            parsed[start_key].strftime("%Y-%m-%d %H:%M:%S"),
        )

    return normalized


def normalize_tool_calls(tool_calls: List[Any]) -> List[Any]:
    """对 LLM 产出的 tool_calls 做参数标准化（主要用于时间字段）。"""
    fixed: List[Any] = []
    for call in tool_calls:
        if isinstance(call, dict):
            args = call.get("args") or call.get("arguments") or {}
            if isinstance(args, dict):
                call = {**call, "args": validate_and_normalize_tool_args(args)}
            fixed.append(call)
            continue

        # LangChain ToolCall 对象
        try:
            args = getattr(call, "args", None)
            if isinstance(args, dict):
                call.args = validate_and_normalize_tool_args(args)
        except Exception:
            pass
        fixed.append(call)
    return fixed
