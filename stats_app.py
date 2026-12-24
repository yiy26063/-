from __future__ import annotations

from io import BytesIO
from pathlib import Path
import hashlib
import re
import warnings

import lifelines
import matplotlib
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
import streamlit as st
from lifelines import CoxPHFitter, KaplanMeierFitter, WeibullFitter
from lifelines.exceptions import ConvergenceError
from lifelines.statistics import (
    logrank_test,
    multivariate_logrank_test,
    proportional_hazard_test,
)
from matplotlib import font_manager
from matplotlib.ticker import MultipleLocator
from scipy import stats
from sklearn.metrics import auc, roc_curve


ROOT = Path(__file__).resolve().parent
DEFAULT_DATA = ROOT / "biostatistics_demo.csv"
PALETTES = ["deep", "muted", "colorblind", "pastel", "bright", "dark"]
FONT_CANDIDATES = [
    "PingFang TC",
    "Noto Sans CJK TC",
    "Microsoft JhengHei",
    "Arial Unicode MS",
    "Arial",
    "DejaVu Sans",
]

st.set_page_config(page_title="統計分析工作台", page_icon="📊", layout="wide")
st.markdown(
    """
    <style>
    .block-container { max-width: 1440px; padding-top: 2rem; padding-bottom: 3rem; }
    [data-testid="stMetric"] { background: #f7f9f6; border: 1px solid #e7ece7; padding: 1rem; border-radius: 12px; }
    [data-testid="stMetricValue"] { font-size: 1.55rem; }
    .small-note { color: #64746a; font-size: .88rem; }
    </style>
    """,
    unsafe_allow_html=True,
)


def read_dataset(name: str, content: bytes) -> pd.DataFrame:
    suffix = Path(name).suffix.lower()
    stream = BytesIO(content)
    if suffix == ".csv":
        return pd.read_csv(stream, encoding="utf-8-sig")
    if suffix in {".xls", ".xlsx"}:
        return pd.read_excel(stream, sheet_name=0)
    raise ValueError("支援的檔案格式為 CSV、XLS 與 XLSX。")


def default_dataset() -> tuple[pd.DataFrame, str]:
    if DEFAULT_DATA.exists():
        return pd.read_csv(DEFAULT_DATA, encoding="utf-8-sig"), DEFAULT_DATA.name
    raise FileNotFoundError("請在左側上傳 CSV、XLS 或 XLSX 研究資料。")


def clean_numeric(series: pd.Series) -> pd.Series:
    numeric = pd.to_numeric(series, errors="coerce")
    return numeric.replace([np.inf, -np.inf], np.nan)


def is_identifier(column: str) -> bool:
    value = re.sub(r"[\s_\-]+", "", str(column).lower())
    return any(
        token in value
        for token in ("sampleid", "patientid", "subjectid", "recordid", "otherpatientid")
    )


def is_outcome_status(column: str) -> bool:
    value = re.sub(r"[\s_\-()（）]+", "", str(column).lower())
    return any(token in value for token in ("status", "event", "vital"))


def numeric_columns(frame: pd.DataFrame) -> list[str]:
    return [
        column
        for column in frame.columns
        if not is_identifier(str(column))
        and clean_numeric(frame[column]).notna().sum() >= 2
        and clean_numeric(frame[column]).nunique(dropna=True) > 1
    ]


def categorical_columns(frame: pd.DataFrame, exclude: set[str] | None = None) -> list[str]:
    exclude = exclude or set()
    candidates = []
    for column in frame.columns:
        if column in exclude or is_identifier(str(column)):
            continue
        values = frame[column].dropna()
        unique_count = values.nunique()
        if 2 <= unique_count <= 20 and (
            not pd.api.types.is_numeric_dtype(frame[column]) or unique_count <= 10
        ):
            candidates.append(column)
    return candidates


def binary_columns(frame: pd.DataFrame) -> list[str]:
    return [
        column
        for column in frame.columns
        if not is_identifier(str(column)) and frame[column].nunique(dropna=True) == 2
    ]


def format_number(value: float | int, digits: int = 10) -> str:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return "—"
    if not np.isfinite(number):
        return "無法估計"
    return f"{number:.{digits}g}"


def metric_row(items: list[tuple[str, str]]) -> None:
    columns = st.columns(len(items))
    for column, (label, value) in zip(columns, items):
        column.metric(label, value)


def preferred_option(options: list[str], preferred: list[str]) -> int:
    for candidate in preferred:
        for index, option in enumerate(options):
            if candidate.lower() in str(option).lower():
                return index
    return 0


def is_event_value(value: object) -> bool:
    text = str(value).strip().lower()
    if any(
        token in text
        for token in ("event", "positive", "deceased", "dead", "death", "死亡", "逝世")
    ):
        return True
    try:
        return float(value) == 1
    except (TypeError, ValueError):
        return False


def event_mask(series: pd.Series, event_value: object) -> pd.Series:
    expected_text = str(event_value).strip().casefold()
    text_matches = series.map(
        lambda value: str(value).strip().casefold() == expected_text
    )
    try:
        expected_numeric = float(event_value)
    except (TypeError, ValueError):
        matches = text_matches
    else:
        numeric_matches = clean_numeric(series).eq(expected_numeric)
        matches = text_matches | numeric_matches
    matches = matches.astype("boolean")
    return matches.mask(series.isna(), pd.NA)


def configure_plot(palette: str, font: str, font_size: int) -> None:
    sns.set_theme(
        style="whitegrid",
        palette=palette,
        font=font,
        font_scale=font_size / 12,
    )
    matplotlib.rcParams["axes.unicode_minus"] = False


def style_axis(
    axis: matplotlib.axes.Axes,
    font_size: int,
    x_bounds: tuple[float, float] | None = None,
    y_bounds: tuple[float, float] | None = None,
    x_tick: float | None = None,
    y_tick: float | None = None,
) -> None:
    axis.tick_params(axis="both", labelsize=font_size)
    if x_bounds:
        axis.set_xlim(*x_bounds)
    if y_bounds:
        axis.set_ylim(*y_bounds)
    if x_tick and x_tick > 0:
        axis.xaxis.set_major_locator(MultipleLocator(x_tick))
    if y_tick and y_tick > 0:
        axis.yaxis.set_major_locator(MultipleLocator(y_tick))


def download_figure(fig: matplotlib.figure.Figure, stem: str, dpi: int) -> None:
    png = BytesIO()
    fig.savefig(png, format="png", dpi=dpi, bbox_inches="tight", facecolor="white")
    svg = BytesIO()
    fig.savefig(svg, format="svg", bbox_inches="tight", facecolor="white")
    left, right = st.columns(2)
    left.download_button(
        "下載高解析度 PNG",
        data=png.getvalue(),
        file_name=f"{stem}.png",
        mime="image/png",
        key=f"{stem}-png",
        width="stretch",
    )
    right.download_button(
        "下載 SVG 向量圖",
        data=svg.getvalue(),
        file_name=f"{stem}.svg",
        mime="image/svg+xml",
        key=f"{stem}-svg",
        width="stretch",
    )


def set_numeric_axis(
    label: str,
    values: pd.Series,
    key: str,
    default_bounds: tuple[float, float] | None = None,
    default_tick: float = 0.0,
    show_tick_interval: bool = True,
) -> tuple[float, float, float | None] | None:
    values = clean_numeric(values).dropna()
    if values.empty:
        st.caption(f"{label}為類別軸，範圍與刻度自動處理。")
        return None
    if default_bounds:
        minimum, maximum = default_bounds
    else:
        minimum = float(values.min())
        maximum = float(values.max())
        spread = maximum - minimum
        padding = spread * 0.05 if spread else max(abs(minimum) * 0.05, 1.0)
        minimum -= padding
        maximum += padding
    with st.expander(f"自訂 {label} 範圍與刻度", expanded=False):
        custom = st.checkbox(f"啟用自訂 {label} 軸界", key=f"{key}-custom")
        low_col, high_col, tick_col = st.columns(3)
        low = low_col.number_input(
            "最小值",
            value=float(minimum),
            key=f"{key}-min",
            disabled=not custom,
            format="%.6g",
        )
        high = high_col.number_input(
            "最大值",
            value=float(maximum),
            key=f"{key}-max",
            disabled=not custom,
            format="%.6g",
        )
        if show_tick_interval:
            tick = tick_col.number_input(
                "主刻度間距（0 為自動）",
                min_value=0.0,
                value=float(default_tick),
                key=f"{key}-tick",
                disabled=not custom,
                format="%.6g",
            )
        else:
            tick = 0.0
            tick_col.caption("類別軸刻度由資料自動標示。")
    if not custom:
        return None
    if low >= high:
        st.warning(f"{label}軸的最小值必須小於最大值。")
        return None
    return float(low), float(high), float(tick) or None


def chart_text_controls(
    key: str,
    title_default: str,
    x_label_default: str,
    y_label_default: str,
) -> tuple[str, str, str]:
    with st.expander("自訂圖表標題與軸標籤", expanded=False):
        title = st.text_input("圖表標題", title_default, key=f"{key}-title")
        x_col, y_col = st.columns(2)
        x_label = x_col.text_input("X 軸標籤", x_label_default, key=f"{key}-xlabel")
        y_label = y_col.text_input("Y 軸標籤", y_label_default, key=f"{key}-ylabel")
    return title, x_label, y_label


def summarize_numeric(frame: pd.DataFrame, column: str) -> dict[str, float | int]:
    values = clean_numeric(frame[column]).dropna()
    return {
        "有效樣本數": int(values.size),
        "缺失數": int(frame[column].isna().sum()),
        "平均數": values.mean(),
        "標準差": values.std(ddof=1),
        "中位數": values.median(),
        "第 1 四分位數": values.quantile(0.25),
        "第 3 四分位數": values.quantile(0.75),
        "最小值": values.min(),
        "最大值": values.max(),
        "偏態": values.skew(),
        "峰度（超額）": values.kurt(),
    }


def render_descriptive(frame: pd.DataFrame, numbers: list[str]) -> None:
    st.subheader("描述統計")
    if not numbers:
        st.info("目前資料沒有可供描述統計的數值欄位。")
        return
    selected = st.multiselect(
        "選擇數值欄位",
        numbers,
        default=numbers[: min(5, len(numbers))],
        key="desc-numeric",
    )
    group_candidates = categorical_columns(frame)
    group_options = ["不分組"] + group_candidates
    group_by = st.selectbox("分組欄位（選填）", group_options, key="desc-group")
    if not selected:
        st.info("請至少選擇一個數值欄位。")
        return

    if group_by == "不分組":
        table = pd.DataFrame(
            {column: summarize_numeric(frame, column) for column in selected}
        ).T
        st.dataframe(table, width="stretch")
    else:
        rows = []
        for group_value, group_frame in frame.groupby(group_by, dropna=False, observed=True):
            for column in selected:
                row = {"分組": str(group_value), "欄位": column}
                row.update(summarize_numeric(group_frame, column))
                rows.append(row)
        st.dataframe(pd.DataFrame(rows), width="stretch", hide_index=True)
    st.caption("標準差採樣本標準差（ddof=1）；峰度為 Fisher 超額峰度。")


def render_welch(frame: pd.DataFrame, numbers: list[str]) -> None:
    st.subheader("Welch 獨立樣本 t 檢定")
    groups = categorical_columns(frame)
    if not numbers or not groups:
        st.info("此分析需要至少一個數值欄位與一個類別欄位。")
        return
    variable = st.selectbox(
        "結果數值",
        numbers,
        index=preferred_option(numbers, ["Diagnosis Age", "Overall Survival (Months)"]),
        key="welch-variable",
    )
    group_column = st.selectbox(
        "分組欄位",
        groups,
        index=preferred_option(groups, ["Sex"]),
        key="welch-group",
    )
    group_values = sorted(frame[group_column].dropna().unique().tolist(), key=str)
    if len(group_values) < 2:
        st.info("分組欄位至少需要兩個有效類別。")
        return
    group_a_col, group_b_col = st.columns(2)
    most_common = frame[group_column].value_counts().index.tolist()[:2]
    index_a = group_values.index(most_common[0]) if most_common else 0
    index_b = group_values.index(most_common[1]) if len(most_common) > 1 else min(1, len(group_values) - 1)
    group_a = group_a_col.selectbox("組別 A", group_values, index=index_a, key="welch-a")
    group_b = group_b_col.selectbox(
        "組別 B",
        group_values,
        index=index_b,
        key="welch-b",
    )
    if group_a == group_b:
        st.warning("請選擇兩個不同的組別。")
        return
    first = clean_numeric(frame.loc[frame[group_column] == group_a, variable]).dropna()
    second = clean_numeric(frame.loc[frame[group_column] == group_b, variable]).dropna()
    if min(len(first), len(second)) < 2:
        st.warning("兩組都必須至少有 2 筆有效觀測值。")
        return

    mean_a, mean_b = first.mean(), second.mean()
    variance_a, variance_b = first.var(ddof=1), second.var(ddof=1)
    component_a, component_b = variance_a / len(first), variance_b / len(second)
    standard_error = np.sqrt(component_a + component_b)
    denominator = component_a**2 / (len(first) - 1) + component_b**2 / (len(second) - 1)
    degrees_freedom = (component_a + component_b) ** 2 / denominator if denominator else np.nan
    difference = mean_a - mean_b
    statistic = difference / standard_error if standard_error else np.nan
    p_value = 2 * stats.t.sf(abs(statistic), degrees_freedom) if np.isfinite(statistic) else np.nan
    critical = stats.t.ppf(0.975, degrees_freedom) if np.isfinite(degrees_freedom) else np.nan
    ci_low = difference - critical * standard_error if np.isfinite(critical) else np.nan
    ci_high = difference + critical * standard_error if np.isfinite(critical) else np.nan

    metric_row(
        [
            ("t 統計量", format_number(statistic)),
            ("自由度（Welch–Satterthwaite）", format_number(degrees_freedom)),
            ("雙尾 p 值", format_number(p_value, 12)),
            ("平均差（A − B）", format_number(difference)),
        ]
    )
    st.write(
        pd.DataFrame(
            [
                {
                    "組別": str(group_a),
                    "n": len(first),
                    "平均數": mean_a,
                    "標準差": first.std(ddof=1),
                },
                {
                    "組別": str(group_b),
                    "n": len(second),
                    "平均數": mean_b,
                    "標準差": second.std(ddof=1),
                },
            ]
        ).set_index("組別")
    )
    st.caption(
        f"平均差 95% CI：[{format_number(ci_low)}, {format_number(ci_high)}]。"
        " 使用雙尾 Welch 檢定，不假設兩組變異數相等；觀測值須獨立。"
    )


def render_anova(frame: pd.DataFrame, numbers: list[str]) -> None:
    st.subheader("One-way ANOVA")
    groups = categorical_columns(frame)
    if not numbers or not groups:
        st.info("此分析需要至少一個數值欄位與一個類別欄位。")
        return
    variable = st.selectbox(
        "結果數值",
        numbers,
        index=preferred_option(numbers, ["Diagnosis Age", "Overall Survival (Months)"]),
        key="anova-variable",
    )
    group_column = st.selectbox(
        "分組因子",
        groups,
        index=preferred_option(groups, ["Sex"]),
        key="anova-group",
    )
    working = frame[[group_column, variable]].copy()
    working[variable] = clean_numeric(working[variable])
    samples = [
        subset[variable].dropna().to_numpy()
        for _, subset in working.groupby(group_column, observed=True)
    ]
    samples = [sample for sample in samples if sample.size]
    if len(samples) < 2:
        st.info("至少需要兩組有效資料。")
        return
    if min(map(len, samples)) < 2:
        st.warning("每組至少需要 2 筆有效觀測值，才能估計組內變異。")
        return
    result = stats.f_oneway(*samples)
    all_values = np.concatenate(samples)
    grand_mean = all_values.mean()
    between = sum(len(sample) * (sample.mean() - grand_mean) ** 2 for sample in samples)
    total = sum((all_values - grand_mean) ** 2)
    eta_squared = between / total if total else np.nan
    df_between = len(samples) - 1
    df_within = len(all_values) - len(samples)
    levene = stats.levene(*samples, center="median")
    metric_row(
        [
            ("F 統計量", format_number(result.statistic)),
            ("自由度", f"{df_between}, {df_within}"),
            ("p 值", format_number(result.pvalue, 12)),
            ("η²", format_number(eta_squared)),
        ]
    )
    group_summary = (
        working.groupby(group_column, observed=True)[variable]
        .agg(["count", "mean", "std"])
        .rename(columns={"count": "n", "mean": "平均數", "std": "標準差"})
    )
    st.dataframe(group_summary, width="stretch")
    st.caption(
        f"Levene 中位數版本：W = {format_number(levene.statistic)}，"
        f"p = {format_number(levene.pvalue, 12)}。"
        " 本檢定為傳統等變異 one-way ANOVA；若等變異假設不合理，請審慎解讀。"
    )


def render_chi_square(frame: pd.DataFrame) -> None:
    st.subheader("卡方獨立性檢定")
    candidates = categorical_columns(frame)
    if len(candidates) < 2:
        st.info("此分析需要至少兩個類別欄位。")
        return
    left, right = st.columns(2)
    row_column = left.selectbox(
        "列變數",
        candidates,
        index=preferred_option(candidates, ["Sex"]),
        key="chi-row",
    )
    column_options = [column for column in candidates if column != row_column]
    column_column = right.selectbox(
        "欄變數",
        column_options,
        index=preferred_option(column_options, ["Overall Survival Status", "OS status", "Stage"]),
        key="chi-column",
    )
    table = pd.crosstab(frame[row_column], frame[column_column], dropna=True)
    if min(table.shape) < 2:
        st.warning("列與欄變數都必須至少有兩個有效類別。")
        return
    correction = table.shape == (2, 2)
    result = stats.chi2_contingency(table, correction=correction)
    expected = pd.DataFrame(result.expected_freq, index=table.index, columns=table.columns)
    n = int(table.to_numpy().sum())
    dimension = min(table.shape[0] - 1, table.shape[1] - 1)
    uncorrected_statistic = stats.chi2_contingency(table, correction=False).statistic
    cramers_v = (
        np.sqrt(uncorrected_statistic / (n * dimension))
        if n and dimension
        else np.nan
    )
    metric_row(
        [
            ("χ² 統計量", format_number(result.statistic)),
            ("自由度", str(result.dof)),
            ("p 值", format_number(result.pvalue, 12)),
            ("Cramér's V", format_number(cramers_v)),
        ]
    )
    st.markdown("**觀察次數**")
    st.dataframe(table, width="stretch")
    st.markdown("**期望次數**")
    st.dataframe(expected, width="stretch")
    small_expected = int((expected < 5).to_numpy().sum())
    st.caption(
        f"有效樣本數 N = {n}；"
        + ("2×2 表使用 Yates 連續性校正。" if correction else "未使用連續性校正。")
        + f" 期望次數小於 5 的儲存格：{small_expected}/{expected.size}。"
    )
    if small_expected:
        st.warning("部分期望次數小於 5；卡方近似可能不穩定，請考慮合併合理類別或使用精確檢定。")


def render_pearson(frame: pd.DataFrame, numbers: list[str]) -> None:
    st.subheader("Pearson 相關分析")
    if len(numbers) < 2:
        st.info("此分析需要至少兩個數值欄位。")
        return
    left, right = st.columns(2)
    x_column = left.selectbox(
        "變數 X",
        numbers,
        index=preferred_option(numbers, ["Diagnosis Age", "Overall Survival (Months)"]),
        key="pearson-x",
    )
    y_options = [column for column in numbers if column != x_column]
    y_column = right.selectbox(
        "變數 Y",
        y_options,
        index=preferred_option(y_options, ["Overall Survival (Months)", "Diagnosis Age"]),
        key="pearson-y",
    )
    pairs = pd.DataFrame(
        {
            "x": clean_numeric(frame[x_column]),
            "y": clean_numeric(frame[y_column]),
        }
    ).dropna()
    if len(pairs) < 3:
        st.warning("成對有效觀測值至少需要 3 筆。")
        return
    try:
        result = stats.pearsonr(pairs["x"], pairs["y"])
        interval = result.confidence_interval(confidence_level=0.95)
    except ValueError as error:
        st.error(f"無法計算 Pearson 相關：{error}")
        return
    metric_row(
        [
            ("Pearson r", format_number(result.statistic)),
            ("p 值（雙尾）", format_number(result.pvalue, 12)),
            ("成對有效樣本數", str(len(pairs))),
            ("95% CI", f"[{format_number(interval.low)}, {format_number(interval.high)}]"),
        ]
    )
    st.caption("採雙尾檢定；信賴區間使用 Fisher z 轉換。線性關係與離群值可能影響解讀。")


def render_mann_whitney(frame: pd.DataFrame, numbers: list[str]) -> None:
    st.subheader("Mann–Whitney U 檢定（無母數二組比較）")
    groups = categorical_columns(frame)
    if not numbers or not groups:
        st.info("此分析需要至少一個數值欄位與一個類別欄位。")
        return
    variable = st.selectbox(
        "結果數值",
        numbers,
        index=preferred_option(numbers, ["Diagnosis Age", "Overall Survival (Months)"]),
        key="mw-variable",
    )
    group_column = st.selectbox(
        "分組欄位",
        groups,
        index=preferred_option(groups, ["Sex"]),
        key="mw-group",
    )
    group_values = sorted(frame[group_column].dropna().unique().tolist(), key=str)
    if len(group_values) < 2:
        st.info("分組欄位至少需要兩個有效類別。")
        return
    counts = frame[group_column].value_counts()
    most_common = counts.index.tolist()[:2]
    index_a = group_values.index(most_common[0]) if most_common else 0
    index_b = group_values.index(most_common[1]) if len(most_common) > 1 else 1
    left, right = st.columns(2)
    group_a = left.selectbox("組別 A", group_values, index=index_a, key="mw-a")
    group_b = right.selectbox("組別 B", group_values, index=index_b, key="mw-b")
    if group_a == group_b:
        st.warning("請選擇兩個不同的組別。")
        return
    first = clean_numeric(frame.loc[frame[group_column] == group_a, variable]).dropna()
    second = clean_numeric(frame.loc[frame[group_column] == group_b, variable]).dropna()
    if not len(first) or not len(second):
        st.warning("兩組都需要至少一筆有效觀測值。")
        return
    result = stats.mannwhitneyu(
        first,
        second,
        alternative="two-sided",
        method="auto",
    )
    rank_biserial = 2 * result.statistic / (len(first) * len(second)) - 1
    metric_row(
        [
            ("U 統計量", format_number(result.statistic)),
            ("雙尾 p 值", format_number(result.pvalue, 12)),
            ("組別樣本數", f"{len(first)}, {len(second)}"),
            ("Rank-biserial r", format_number(rank_biserial)),
        ]
    )
    st.caption(
        f"{group_a} 中位數 = {format_number(first.median())}；"
        f"{group_b} 中位數 = {format_number(second.median())}。"
        "使用雙尾檢定，SciPy method=auto（小樣本無 ties 時採 exact，否則採漸近法）。"
    )


def render_kruskal(frame: pd.DataFrame, numbers: list[str]) -> None:
    st.subheader("Kruskal–Wallis 檢定（無母數多組比較）")
    groups = categorical_columns(frame)
    if not numbers or not groups:
        st.info("此分析需要至少一個數值欄位與一個類別欄位。")
        return
    variable = st.selectbox(
        "結果數值",
        numbers,
        index=preferred_option(numbers, ["Diagnosis Age", "Overall Survival (Months)"]),
        key="kw-variable",
    )
    group_column = st.selectbox(
        "分組因子",
        groups,
        index=preferred_option(groups, ["Neoplasm Disease Stage", "Sex"]),
        key="kw-group",
    )
    grouped = frame[[group_column, variable]].copy()
    grouped[variable] = clean_numeric(grouped[variable])
    samples = [
        subset[variable].dropna().to_numpy()
        for _, subset in grouped.groupby(group_column, observed=True)
    ]
    samples = [sample for sample in samples if sample.size]
    if len(samples) < 2:
        st.info("至少需要兩組有效資料。")
        return
    if any(sample.size < 2 for sample in samples):
        st.warning("每組至少需要 2 筆有效觀測值，才能估計 Kruskal–Wallis 檢定與效果量。")
        return
    try:
        result = stats.kruskal(*samples, nan_policy="omit")
    except ValueError as error:
        st.warning(f"Kruskal–Wallis 無法計算：{error}")
        return
    n_total = sum(len(sample) for sample in samples)
    degrees_freedom = len(samples) - 1
    epsilon_squared = max(0.0, (result.statistic - len(samples) + 1) / (n_total - len(samples)))
    metric_row(
        [
            ("H 統計量", format_number(result.statistic)),
            ("自由度", str(degrees_freedom)),
            ("p 值", format_number(result.pvalue, 12)),
            ("ε² 效果量", format_number(epsilon_squared)),
        ]
    )
    medians = (
        grouped.groupby(group_column, observed=True)[variable]
        .agg(["count", "median"])
        .rename(columns={"count": "n", "median": "中位數"})
    )
    st.dataframe(medians, width="stretch")
    st.caption("此 omnibus 檢定不指出哪些組別彼此不同；需要時請另做多重比較校正後的事後檢定。")


def render_fisher(frame: pd.DataFrame) -> None:
    st.subheader("Fisher 精確檢定（2×2 類別資料）")
    candidates = binary_columns(frame)
    if len(candidates) < 2:
        st.info("此分析需要至少兩個二元欄位。")
        return
    left, right = st.columns(2)
    row_column = left.selectbox(
        "列變數",
        candidates,
        index=preferred_option(candidates, ["Sex"]),
        key="fisher-row",
    )
    column_options = [column for column in candidates if column != row_column]
    column_column = right.selectbox(
        "欄變數",
        column_options,
        index=preferred_option(column_options, ["Overall Survival Status", "OS status"]),
        key="fisher-column",
    )
    table = pd.crosstab(frame[row_column], frame[column_column], dropna=True)
    if table.shape != (2, 2):
        st.warning("Fisher 精確檢定要求移除缺失值後恰為 2×2 列聯表。")
        return
    result = stats.fisher_exact(table, alternative="two-sided")
    metric_row(
        [
            ("樣本勝算比", format_number(result.statistic)),
            ("雙尾 exact p 值", format_number(result.pvalue, 12)),
            ("有效樣本數", str(int(table.to_numpy().sum()))),
        ]
    )
    st.dataframe(table, width="stretch")
    st.caption("採雙尾 Fisher exact test；樣本勝算比為條件式最大概似估計。")


def render_spearman(frame: pd.DataFrame, numbers: list[str]) -> None:
    st.subheader("Spearman 等級相關（無母數相關分析）")
    if len(numbers) < 2:
        st.info("此分析需要至少兩個數值欄位。")
        return
    left, right = st.columns(2)
    x_column = left.selectbox(
        "變數 X",
        numbers,
        index=preferred_option(numbers, ["Diagnosis Age", "Overall Survival (Months)"]),
        key="spearman-x",
    )
    y_options = [column for column in numbers if column != x_column]
    y_column = right.selectbox(
        "變數 Y",
        y_options,
        index=preferred_option(y_options, ["Overall Survival (Months)", "Diagnosis Age"]),
        key="spearman-y",
    )
    pairs = pd.DataFrame(
        {
            "x": clean_numeric(frame[x_column]),
            "y": clean_numeric(frame[y_column]),
        }
    ).dropna()
    if len(pairs) < 3:
        st.warning("成對有效觀測值至少需要 3 筆。")
        return
    if pairs["x"].nunique() < 2 or pairs["y"].nunique() < 2:
        st.warning("兩個欄位都必須有變異，才能計算相關係數。")
        return
    result = stats.spearmanr(pairs["x"], pairs["y"], alternative="two-sided")
    metric_row(
        [
            ("Spearman ρ", format_number(result.statistic)),
            ("雙尾 p 值", format_number(result.pvalue, 12)),
            ("成對有效樣本數", str(len(pairs))),
        ]
    )
    st.caption("Spearman ρ 使用平均秩處理 ties；p 值由 SciPy 計算，為雙尾檢定。")


def render_roc(
    frame: pd.DataFrame,
    numbers: list[str],
    palette: str,
    font: str,
    font_size: int,
    dpi: int,
) -> None:
    st.subheader("ROC 分析")
    targets = binary_columns(frame)
    scores = [
        column
        for column in numbers
        if column not in targets and not is_outcome_status(str(column))
    ]
    if not targets or not scores:
        st.info("ROC 需要一個二元真實結果欄位，以及另一個數值預測分數欄位。")
        return
    target_column = st.selectbox(
        "二元真實結果",
        targets,
        index=preferred_option(
            targets,
            ["Event Status", "OS status", "Overall Survival Status"],
        ),
        key="roc-target",
    )
    score_options = [column for column in scores if column != target_column]
    if not score_options:
        st.info("找不到可用的數值預測分數欄位。")
        return
    score_column = st.selectbox(
        "預測分數",
        score_options,
        index=preferred_option(
            score_options,
            ["Biomarker Level", "Diagnosis Age", "TMB", "Mutation Count"],
        ),
        key="roc-score",
    )
    levels = sorted(frame[target_column].dropna().unique().tolist(), key=str)
    positive = st.selectbox(
        "陽性（事件）類別",
        levels,
        index=next((i for i, value in enumerate(levels) if is_event_value(value)), 0),
        format_func=str,
        key="roc-positive",
    )
    low_score_positive = st.checkbox(
        "數值越低越可能為陽性",
        value=False,
        key="roc-low-score-positive",
    )
    bootstrap_count = st.slider(
        "Stratified bootstrap 重複次數（95% AUC CI）",
        min_value=200,
        max_value=3000,
        value=1000,
        step=200,
        key="roc-bootstrap-count",
    )
    seed = st.number_input(
        "Bootstrap 隨機種子",
        min_value=0,
        max_value=2_147_483_647,
        value=2026,
        step=1,
        key="roc-bootstrap-seed",
    )

    working = pd.DataFrame(
        {
            "outcome": event_mask(frame[target_column], positive),
            "score": clean_numeric(frame[score_column]),
        }
    ).dropna()
    y_true = working["outcome"].astype(int).to_numpy()
    raw_scores = working["score"].to_numpy(dtype=float)
    positive_scores = raw_scores[y_true == 1]
    negative_scores = raw_scores[y_true == 0]
    if len(positive_scores) < 2 or len(negative_scores) < 2:
        st.warning("ROC 至少需要 2 筆陽性與 2 筆陰性觀測值。")
        return
    if np.unique(raw_scores).size < 2:
        st.warning("預測分數沒有變異，無法建立 ROC 曲線。")
        return
    oriented_scores = -raw_scores if low_score_positive else raw_scores
    fpr, tpr, thresholds = roc_curve(y_true, oriented_scores, pos_label=1, drop_intermediate=False)
    observed_auc = float(auc(fpr, tpr))
    youden = tpr - fpr
    best_index = int(np.argmax(youden[1:]) + 1)
    best_threshold = float(thresholds[best_index])
    if low_score_positive:
        best_threshold = -best_threshold

    rng = np.random.default_rng(int(seed))
    bootstrap_auc = np.empty(int(bootstrap_count), dtype=float)
    for index in range(int(bootstrap_count)):
        sampled_positive = rng.choice(positive_scores, size=len(positive_scores), replace=True)
        sampled_negative = rng.choice(negative_scores, size=len(negative_scores), replace=True)
        bootstrap_auc[index] = auc(
            *roc_curve(
                np.r_[np.ones(len(sampled_positive)), np.zeros(len(sampled_negative))],
                np.r_[sampled_positive, sampled_negative]
                if not low_score_positive
                else -np.r_[sampled_positive, sampled_negative],
                pos_label=1,
            )[:2]
        )
    ci_low, ci_high = np.quantile(bootstrap_auc, [0.025, 0.975])
    best_sensitivity = float(tpr[best_index])
    best_specificity = float(1 - fpr[best_index])
    metric_row(
        [
            ("AUC", format_number(observed_auc)),
            ("AUC 95% bootstrap CI", f"[{format_number(ci_low)}, {format_number(ci_high)}]"),
            ("有效樣本數（陽性／陰性）", f"{len(working)}（{len(positive_scores)}／{len(negative_scores)}）"),
            ("Youden 閾值", format_number(best_threshold)),
        ]
    )
    st.caption(
        f"Youden 閾值的 sensitivity = {format_number(best_sensitivity)}，"
        f"specificity = {format_number(best_specificity)}。"
        "CI 為分層百分位 bootstrap；陽性與陰性分別重抽，未做外部驗證或 optimism correction。"
    )

    x_axis_options = set_numeric_axis(
        "X 軸",
        pd.Series(fpr),
        "roc-x-axis",
        default_bounds=(0.0, 1.0),
        default_tick=0.1,
    )
    y_axis_options = set_numeric_axis(
        "Y 軸",
        pd.Series(tpr),
        "roc-y-axis",
        default_bounds=(0.0, 1.0),
        default_tick=0.1,
    )
    title, x_label, y_label = chart_text_controls(
        f"roc-chart-{target_column}-{score_column}-{positive}",
        f"ROC：{score_column} 預測 {positive}",
        "1 − 特異度（False Positive Rate）",
        "敏感度（True Positive Rate）",
    )
    configure_plot(palette, font, font_size)
    fig, axis = plt.subplots(figsize=(8, 7), constrained_layout=True)
    axis.plot(
        fpr,
        tpr,
        color=sns.color_palette(palette, n_colors=1)[0],
        linewidth=2.3,
        label=f"AUC = {observed_auc:.4f}",
    )
    axis.plot([0, 1], [0, 1], color="#929c94", linestyle="--", linewidth=1.2, label="隨機分類")
    axis.set_title(title, fontsize=font_size + 2, pad=14)
    axis.set_xlabel(x_label, fontsize=font_size + 1)
    axis.set_ylabel(y_label, fontsize=font_size + 1)
    style_axis(
        axis,
        font_size,
        (x_axis_options[0], x_axis_options[1]) if x_axis_options else (0.0, 1.0),
        (y_axis_options[0], y_axis_options[1]) if y_axis_options else (0.0, 1.0),
        x_axis_options[2] if x_axis_options else 0.1,
        y_axis_options[2] if y_axis_options else 0.1,
    )
    axis.legend(loc="lower right", fontsize=font_size)
    st.pyplot(fig, width="stretch")
    download_figure(fig, "roc-curve", dpi)
    plt.close(fig)


def render_plot(
    frame: pd.DataFrame,
    numbers: list[str],
    palette: str,
    font: str,
    font_size: int,
    dpi: int,
) -> None:
    st.subheader("Seaborn 圖表")
    plot_type = st.selectbox(
        "圖表類型",
        ["盒鬚圖", "散佈圖", "長條圖"],
        key="plot-type",
    )
    categories = categorical_columns(frame)
    if plot_type == "散佈圖":
        if len(numbers) < 2:
            st.info("散佈圖需要至少兩個數值欄位。")
            return
        x_col, y_col = st.columns(2)
        x_var = x_col.selectbox(
            "X 軸",
            numbers,
            index=preferred_option(numbers, ["Diagnosis Age"]),
            key="scatter-x",
        )
        y_var = y_col.selectbox(
            "Y 軸",
            [column for column in numbers if column != x_var],
            index=preferred_option(
                [column for column in numbers if column != x_var],
                ["Overall Survival (Months)"],
            ),
            key="scatter-y",
        )
    else:
        if not numbers or not categories:
            st.info(f"{plot_type}需要數值欄位與類別欄位。")
            return
        x_col, y_col = st.columns(2)
        x_var = x_col.selectbox(
            "X 軸（類別）",
            categories,
            index=preferred_option(categories, ["Sex"]),
            key=f"{plot_type}-x",
        )
        y_var = y_col.selectbox(
            "Y 軸（數值）",
            numbers,
            index=preferred_option(numbers, ["Diagnosis Age", "Overall Survival (Months)"]),
            key=f"{plot_type}-y",
        )

    plot_data = frame[[x_var, y_var]].copy()
    plot_data[y_var] = clean_numeric(plot_data[y_var])
    plot_data = plot_data.dropna()
    if plot_data.empty:
        st.warning("選定欄位沒有成對的有效資料。")
        return

    x_axis_options = set_numeric_axis("X 軸", plot_data[x_var], f"{plot_type}-x-axis")
    y_axis_options = set_numeric_axis("Y 軸", plot_data[y_var], f"{plot_type}-y-axis")
    title, x_label, y_label = chart_text_controls(
        f"{plot_type}-chart-{frame.columns.get_loc(x_var)}-{frame.columns.get_loc(y_var)}",
        f"{plot_type}：{y_var} × {x_var}",
        str(x_var),
        str(y_var),
    )
    configure_plot(palette, font, font_size)
    fig, axis = plt.subplots(figsize=(9, 5.5), constrained_layout=True)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", category=FutureWarning)
        if plot_type == "盒鬚圖":
            sns.boxplot(data=plot_data, x=x_var, y=y_var, palette=palette, ax=axis)
        elif plot_type == "散佈圖":
            sns.scatterplot(
                data=plot_data,
                x=x_var,
                y=y_var,
                color=sns.color_palette(palette, n_colors=1)[0],
                alpha=0.78,
                edgecolor="white",
                linewidth=0.35,
                ax=axis,
            )
        else:
            sns.barplot(
                data=plot_data,
                x=x_var,
                y=y_var,
                palette=palette,
                errorbar=("ci", 95),
                ax=axis,
            )
    axis.set_xlabel(x_label, fontsize=font_size + 1)
    axis.set_ylabel(y_label, fontsize=font_size + 1)
    axis.set_title(title, fontsize=font_size + 2, pad=14)
    style_axis(
        axis,
        font_size,
        (x_axis_options[0], x_axis_options[1]) if x_axis_options else None,
        (y_axis_options[0], y_axis_options[1]) if y_axis_options else None,
        x_axis_options[2] if x_axis_options else None,
        y_axis_options[2] if y_axis_options else None,
    )
    st.pyplot(fig, width="stretch")
    download_figure(fig, f"seaborn-{plot_type}", dpi)
    plt.close(fig)
    if plot_type == "長條圖":
        st.caption(
            f"圖表以 {len(plot_data)} 筆完整觀測值繪製；"
            "長條圖誤差線為 95% bootstrap 信賴區間。"
        )
    else:
        st.caption(f"圖表以 {len(plot_data)} 筆完整觀測值繪製。")


def survival_frame(
    frame: pd.DataFrame,
    duration_col: str,
    event_col: str,
    event_value: object,
) -> pd.DataFrame:
    duration = clean_numeric(frame[duration_col])
    observed = event_mask(frame[event_col], event_value)
    valid = duration.notna() & frame[event_col].notna() & (duration >= 0)
    result = pd.DataFrame(
        {
            "duration": duration.loc[valid],
            "event": observed.loc[valid].astype(bool),
        },
        index=frame.index[valid],
    )
    return result


def render_survival(
    frame: pd.DataFrame,
    numbers: list[str],
    palette: str,
    font: str,
    font_size: int,
    dpi: int,
) -> None:
    st.subheader("Overall survival：Kaplan–Meier 與 Weibull")
    st.caption(
        "Kaplan–Meier 是非母數估計；另提供有母數 Weibull 生存曲線。"
        "事件欄位需為二元狀態，並選擇代表事件已發生的值（例如死亡）；"
        "時間欄位需使用正確的追蹤時間單位。"
    )
    event_columns = binary_columns(frame)
    if not numbers or not event_columns:
        st.info("生存分析需要數值追蹤時間欄位與二元／類別事件欄位。")
        return
    duration_col = st.selectbox(
        "追蹤時間（duration）",
        numbers,
        index=preferred_option(numbers, ["Overall Survival (Months)", "Overall Survival"]),
        key="survival-duration",
    )
    event_col = st.selectbox(
        "事件狀態欄位",
        event_columns,
        index=preferred_option(
            event_columns,
            ["Event Status", "OS status", "Overall Survival Status"],
        ),
        key="survival-event-column",
    )
    event_values = sorted(frame[event_col].dropna().unique().tolist(), key=str)
    event_index = next((i for i, value in enumerate(event_values) if is_event_value(value)), 0)
    event_value = st.selectbox(
        "哪個值代表事件已發生？（例如死亡 = 1）",
        event_values,
        index=event_index,
        format_func=str,
        key="survival-event-value",
    )
    group_categories = categorical_columns(frame, {event_col})
    group_options = ["整體"] + group_categories
    default_group = preferred_option(group_categories, ["Sex"])
    group_col = st.selectbox(
        "分層欄位（選填）",
        group_options,
        index=default_group + 1 if group_categories else 0,
        key="survival-group",
    )
    method = st.radio(
        "曲線估計方法",
        ["Kaplan–Meier（非母數）", "Weibull（有母數）"],
        horizontal=True,
        key="survival-method",
    )
    show_ci = st.checkbox("顯示 95% 信賴區間", value=True, key="survival-ci")
    analysis = survival_frame(frame, duration_col, event_col, event_value)
    if group_col != "整體":
        analysis[group_col] = frame.loc[analysis.index, group_col]
        analysis = analysis.dropna(subset=[group_col])
    analysis = analysis.loc[analysis["duration"] >= 0]
    zero_duration_count = int((analysis["duration"] == 0).sum())
    if method.startswith("Weibull") and zero_duration_count:
        analysis = analysis.loc[analysis["duration"] > 0]
        st.warning(
            f"Weibull 模型要求追蹤時間大於 0；已明確排除 {zero_duration_count} 筆零時間紀錄。"
            "Kaplan–Meier 模型可保留零時間。"
        )
    if len(analysis) < 2 or analysis["event"].nunique() < 2:
        st.warning("有效追蹤資料不足，或事件欄位在此資料中沒有事件與設限兩種狀態。")
        return
    if not analysis["event"].any():
        st.warning("目前選取的事件值沒有任何事件發生。")
        return

    groups: list[tuple[str, pd.DataFrame]]
    if group_col == "整體":
        groups = [("整體", analysis)]
    else:
        groups = [
            (str(value), subset)
            for value, subset in analysis.groupby(group_col, observed=True)
        ]
    if len(groups) > 10:
        st.warning("分層類別超過 10 組，請先合併類別以確保圖表可讀。")
        return

    x_axis_options = set_numeric_axis(
        "X 軸",
        analysis["duration"],
        "survival-x-axis",
    )
    y_axis_options = set_numeric_axis(
        "Y 軸",
        pd.Series([0.0, 1.0]),
        "survival-y-axis",
        default_bounds=(0.0, 1.02),
        default_tick=0.1,
    )
    title, x_label, y_label = chart_text_controls(
        f"survival-chart-{method}-{duration_col}",
        f"Overall survival — {method}",
        f"追蹤時間：{duration_col}",
        "存活機率",
    )
    configure_plot(palette, font, font_size)
    colors = sns.color_palette(palette, n_colors=max(len(groups), 1))
    fig, axis = plt.subplots(figsize=(9, 5.7), constrained_layout=True)
    estimates = []
    fitted_models = []
    try:
        for index, (label, subset) in enumerate(groups):
            color = colors[index]
            if method.startswith("Kaplan"):
                estimator = KaplanMeierFitter()
                estimator.fit(
                    subset["duration"],
                    event_observed=subset["event"],
                    label=label,
                )
                estimator.plot_survival_function(
                    ax=axis,
                    ci_show=show_ci,
                    color=color,
                    show_censors=True,
                )
                median = estimator.median_survival_time_
                estimates.append(
                    {
                        "組別": label,
                        "n": len(subset),
                        "事件數": int(subset["event"].sum()),
                        "中位存活時間": median,
                    }
                )
            else:
                estimator = WeibullFitter()
                estimator.fit(
                    subset["duration"],
                    event_observed=subset["event"],
                    label=label,
                )
                estimator.plot_survival_function(
                    ax=axis,
                    ci_show=show_ci,
                    color=color,
                )
                estimates.append(
                    {
                        "組別": label,
                        "n": len(subset),
                        "事件數": int(subset["event"].sum()),
                        "中位存活時間": estimator.percentile(0.5),
                        "Weibull λ": estimator.lambda_,
                        "Weibull ρ": estimator.rho_,
                        "AIC": estimator.AIC_,
                    }
                )
            fitted_models.append(estimator)
    except (ValueError, ConvergenceError) as error:
        plt.close(fig)
        st.error(f"生存曲線無法估計：{error}")
        return

    axis.set_title(title, fontsize=font_size + 2, pad=14)
    axis.set_xlabel(x_label, fontsize=font_size + 1)
    axis.set_ylabel(y_label, fontsize=font_size + 1)
    if y_axis_options is None:
        axis.set_ylim(0, 1.02)
    style_axis(
        axis,
        font_size,
        (x_axis_options[0], x_axis_options[1]) if x_axis_options else None,
        (y_axis_options[0], y_axis_options[1]) if y_axis_options else None,
        x_axis_options[2] if x_axis_options else None,
        y_axis_options[2] if y_axis_options else None,
    )
    st.pyplot(fig, width="stretch")
    download_figure(fig, "overall-survival", dpi)
    plt.close(fig)
    st.dataframe(pd.DataFrame(estimates), width="stretch", hide_index=True)
    st.caption(
        f"納入 {len(analysis)} 筆；事件 {int(analysis['event'].sum())}，"
        f"設限 {int((~analysis['event']).sum())}；排除 {len(frame) - len(analysis)} 筆。"
    )

    if group_col != "整體" and len(groups) >= 2:
        try:
            if len(groups) == 2:
                first, second = (subset for _, subset in groups)
                test = logrank_test(
                    first["duration"],
                    second["duration"],
                    event_observed_A=first["event"],
                    event_observed_B=second["event"],
                )
                degrees_freedom = 1
            else:
                test = multivariate_logrank_test(
                    analysis["duration"],
                    analysis[group_col],
                    analysis["event"],
                )
                degrees_freedom = len(groups) - 1
            st.markdown("**組間比較：Log-rank 檢定**")
            metric_row(
                [
                    ("χ² 統計量", format_number(test.test_statistic)),
                    ("自由度", str(degrees_freedom)),
                    ("p 值", format_number(test.p_value, 12)),
                ]
            )
        except ValueError as error:
            st.warning(f"Log-rank 檢定未能計算：{error}")


def render_cox(
    frame: pd.DataFrame,
    numbers: list[str],
    palette: str,
    font: str,
    font_size: int,
    dpi: int,
) -> None:
    st.subheader("Cox 比例風險迴歸")
    event_columns = binary_columns(frame)
    if not numbers or not event_columns:
        st.info("Cox 迴歸需要數值追蹤時間欄位與事件狀態欄位。")
        return
    duration_col = st.selectbox(
        "追蹤時間（duration）",
        numbers,
        index=preferred_option(numbers, ["Overall Survival (Months)", "Overall Survival"]),
        key="cox-duration",
    )
    event_col = st.selectbox(
        "事件狀態欄位",
        event_columns,
        index=preferred_option(
            event_columns,
            ["Event Status", "OS status", "Overall Survival Status"],
        ),
        key="cox-event-column",
    )
    event_values = sorted(frame[event_col].dropna().unique().tolist(), key=str)
    event_index = next((i for i, value in enumerate(event_values) if is_event_value(value)), 0)
    event_value = st.selectbox(
        "事件發生值",
        event_values,
        index=event_index,
        format_func=str,
        key="cox-event-value",
    )
    covariate_options = [
        column
        for column in frame.columns
        if column not in {duration_col, event_col}
        and not is_identifier(str(column))
        and not is_outcome_status(str(column))
        and frame[column].nunique(dropna=True) >= 2
        and (
            pd.api.types.is_numeric_dtype(frame[column])
            or frame[column].nunique(dropna=True) <= 10
        )
    ]
    defaults = [
        column
        for column in ["Age", "Treatment Group", "Diagnosis Age", "Sex"]
        if column in covariate_options
    ]
    covariates = st.multiselect(
        "解釋變數（類別欄位會以 reference coding 建立虛擬變數；狀態／事件欄位不列入）",
        covariate_options,
        default=defaults,
        key="cox-covariates",
    )
    penalizer = st.number_input(
        "L2 penalizer（一般模型設為 0；收斂困難時可調高）",
        min_value=0.0,
        max_value=10.0,
        value=0.0,
        step=0.01,
        format="%.2f",
        key="cox-penalizer",
    )
    if not covariates:
        st.info("請至少選擇一個解釋變數。")
        return
    if any(is_identifier(str(column)) for column in covariates):
        st.error("識別碼欄位不應作為 Cox 解釋變數。")
        return

    base = survival_frame(frame, duration_col, event_col, event_value)
    for column in covariates:
        base[column] = frame.loc[base.index, column]
    complete = base.dropna(subset=covariates)
    if len(complete) < len(covariates) + 2 or complete["event"].sum() < 2:
        st.warning("完整案例或事件數不足，無法可靠估計目前模型。")
        return
    model_data = complete[["duration", "event", *covariates]].copy()
    for column in covariates:
        if pd.api.types.is_numeric_dtype(model_data[column]):
            model_data[column] = clean_numeric(model_data[column])
        else:
            model_data[column] = model_data[column].astype("category")
    model_data = model_data.dropna()
    categorical = [
        column
        for column in covariates
        if not pd.api.types.is_numeric_dtype(model_data[column])
    ]
    if categorical:
        model_data = pd.get_dummies(
            model_data,
            columns=categorical,
            drop_first=True,
            dtype=float,
        )
    model_data = model_data.loc[:, ~model_data.columns.duplicated()]
    model_covariates = [column for column in model_data.columns if column not in {"duration", "event"}]
    constant_columns = [
        column for column in model_covariates if model_data[column].nunique(dropna=True) <= 1
    ]
    if constant_columns:
        model_data = model_data.drop(columns=constant_columns)
        model_covariates = [column for column in model_covariates if column not in constant_columns]
    if not model_covariates:
        st.warning("選定變數沒有可估計的變異。")
        return

    try:
        cox = CoxPHFitter(penalizer=penalizer)
        cox.fit(model_data, duration_col="duration", event_col="event")
    except (ValueError, ConvergenceError, np.linalg.LinAlgError) as error:
        st.error(f"Cox 模型估計失敗：{error}")
        st.caption("可檢查共線性、稀疏類別、缺失值或提高 L2 penalizer。")
        return

    likelihood_test = cox.log_likelihood_ratio_test()
    metric_row(
        [
            ("完整案例 N", f"{len(model_data)}"),
            ("事件數", f"{int(model_data['event'].sum())}"),
            ("Concordance index", format_number(cox.concordance_index_)),
            ("整體 LR 檢定 p 值", format_number(likelihood_test.p_value, 12)),
        ]
    )
    summary = cox.summary.reset_index().rename(
        columns={
            "covariate": "變數",
            "coef": "β",
            "exp(coef)": "Hazard Ratio",
            "se(coef)": "標準誤",
            "z": "z",
            "p": "p 值",
            "exp(coef) lower 95%": "HR 95% CI 下限",
            "exp(coef) upper 95%": "HR 95% CI 上限",
        }
    )
    display_columns = [
        column
        for column in ["變數", "β", "標準誤", "z", "p 值", "Hazard Ratio", "HR 95% CI 下限", "HR 95% CI 上限"]
        if column in summary
    ]
    st.dataframe(summary[display_columns], width="stretch", hide_index=True)
    st.caption(
        f"整體 likelihood-ratio 檢定：χ² = {format_number(likelihood_test.test_statistic)}，"
        f"df = {likelihood_test.degrees_freedom}；部分 AIC = {format_number(cox.AIC_partial_)}。"
        " 類別變數採 reference coding；HR > 1 代表事件瞬時風險較高。"
    )
    try:
        ph = proportional_hazard_test(cox, model_data, time_transform="rank")
        ph_table = ph.summary.reset_index().rename(
            columns={"index": "變數", "test_statistic": "χ² 統計量", "p": "p 值"}
        )
        st.markdown("**比例風險假設檢查（Schoenfeld 殘差，rank 時間轉換）**")
        st.dataframe(ph_table, width="stretch", hide_index=True)
    except (ValueError, KeyError) as error:
        st.warning(f"比例風險假設檢查未能計算：{error}")
    st.caption("比例風險假設檢定的低 p 值可能表示該共變數違反 PH 假設；請搭配診斷與研究設計解讀。")

    x_values = pd.concat(
        [
            clean_numeric(cox.summary["exp(coef) lower 95%"]),
            clean_numeric(cox.summary["exp(coef) upper 95%"]),
        ],
        ignore_index=True,
    )
    x_axis_options = set_numeric_axis("X 軸", x_values, "cox-hr-axis")
    y_axis_options = set_numeric_axis(
        "Y 軸",
        pd.Series(np.arange(len(summary), dtype=float)),
        "cox-term-axis",
        default_bounds=(-0.5, max(len(summary) - 0.5, 0.5)),
        show_tick_interval=False,
    )
    title, x_label, y_label = chart_text_controls(
        "cox-chart",
        "Cox 模型 Hazard Ratio 與 95% CI",
        "Hazard Ratio",
        "解釋變數",
    )
    configure_plot(palette, font, font_size)
    fig, axis = plt.subplots(figsize=(8, max(3.2, 0.55 * len(summary))), constrained_layout=True)
    cox.plot(
        hazard_ratios=True,
        ax=axis,
        c=sns.color_palette(palette, n_colors=1)[0],
    )
    axis.set_title(title, fontsize=font_size + 2)
    axis.set_xlabel(x_label, fontsize=font_size + 1)
    axis.set_ylabel(y_label, fontsize=font_size + 1)
    axis.axvline(1, color="#777777", linestyle="--", linewidth=1)
    style_axis(
        axis,
        font_size,
        (x_axis_options[0], x_axis_options[1]) if x_axis_options else None,
        (y_axis_options[0], y_axis_options[1]) if y_axis_options else None,
        x_axis_options[2] if x_axis_options else None,
        y_axis_options[2] if y_axis_options else None,
    )
    st.pyplot(fig, width="stretch")
    download_figure(fig, "cox-hazard-ratios", dpi)
    plt.close(fig)


def main() -> None:
    st.title("BioStat Studio｜生物統計繪圖平台")
    st.markdown(
        "從資料整理、統計分析到投稿級圖表，整合於單一研究工作流程。"
        "所有計算在執行此 Streamlit 程式的環境中完成。"
    )

    with st.sidebar:
        st.header("繪圖外觀")
        installed_fonts = {font.name for font in font_manager.fontManager.ttflist}
        fonts = [font for font in FONT_CANDIDATES if font in installed_fonts]
        if not fonts:
            fonts = ["DejaVu Sans"]
        default_font = "PingFang TC" if "PingFang TC" in fonts else fonts[0]
        font = st.selectbox("字型", fonts, index=fonts.index(default_font))
        font_size = st.slider("字級", min_value=8, max_value=24, value=12)
        palette = st.selectbox("Seaborn 配色", PALETTES, index=0)
        dpi = st.select_slider("PNG 解析度（DPI）", options=[150, 300, 450, 600], value=300)
        st.caption("SVG 為向量格式；PNG 依此 DPI 輸出。")

    tabs = st.tabs(["匯入資料與明細", "描述統計", "卡方檢定", "存活率分析", "投稿級繪圖"])
    with tabs[0]:
        st.subheader("匯入研究資料")
        uploaded = st.file_uploader(
            "上傳 CSV 或 Excel 檔案",
            type=["csv", "xls", "xlsx"],
            help="Excel 使用第一個工作表；檔案會由目前執行此工作台的主機處理。",
            key="research-data-uploader",
        )
        if uploaded is not None:
            content = uploaded.getvalue()
            signature = hashlib.sha256(uploaded.name.encode("utf-8") + content).hexdigest()
            source = uploaded.name
        else:
            content = None
            signature = f"default:{DEFAULT_DATA.resolve()}"
            source = DEFAULT_DATA.name

        if st.session_state.get("dataset_signature") != signature:
            try:
                if uploaded is not None and content is not None:
                    loaded_data = read_dataset(source, content)
                else:
                    loaded_data, source = default_dataset()
            except (OSError, ValueError, ImportError, pd.errors.ParserError) as error:
                st.error(f"無法讀取資料：{error}")
                st.stop()

            if loaded_data.empty:
                st.error("資料檔沒有資料列。")
                st.stop()
            loaded_data.columns = [str(column).strip() for column in loaded_data.columns]
            loaded_data = loaded_data.loc[:, ~loaded_data.columns.duplicated()].copy()
            st.session_state["dataset_signature"] = signature
            st.session_state["dataset_source"] = source
            st.session_state["original_data"] = loaded_data.copy()
            st.session_state["analysis_data"] = loaded_data.copy()

        data = st.session_state["analysis_data"]
        source = st.session_state["dataset_source"]
        if data.empty:
            st.error("目前資料沒有資料列，請重新匯入或還原原始資料。")
            st.stop()

        st.caption(f"目前資料：**{source}**　·　{len(data):,} 筆　·　{len(data.columns):,} 欄")
        st.info(
            "資料在記憶體中處理。若部署於遠端主機，上傳檔案會送至該主機；"
            "請勿上傳未經授權或不適合公開處理的個人與研究資料。"
        )
        metric_row(
            [
                ("資料列", f"{len(data):,}"),
                ("欄位", f"{len(data.columns):,}"),
                ("缺失值總數", f"{int(data.isna().sum().sum()):,}"),
                ("含缺失值資料列", f"{int(data.isna().any(axis=1).sum()):,}"),
            ]
        )

        st.subheader("缺失值處理")
        selected_missing_columns = st.multiselect(
            "依據哪些欄位判斷缺失值",
            options=data.columns.tolist(),
            default=data.columns.tolist(),
            help="刪除在所選欄位中至少有一個缺失值的資料列。",
            key="missing-value-columns",
        )
        rows_with_missing = (
            int(data[selected_missing_columns].isna().any(axis=1).sum())
            if selected_missing_columns
            else 0
        )
        drop_col, restore_col = st.columns(2)
        if drop_col.button(
            f"刪除含缺失值的資料列（{rows_with_missing} 筆）",
            disabled=not selected_missing_columns or rows_with_missing == 0,
            key="drop-missing-rows",
            width="stretch",
        ):
            cleaned_data = data.dropna(subset=selected_missing_columns).reset_index(drop=True)
            if cleaned_data.empty:
                st.warning("刪除後會沒有任何資料列，未變更目前資料。")
            else:
                st.session_state["analysis_data"] = cleaned_data
                data = cleaned_data
                st.success(f"已刪除 {rows_with_missing} 筆含缺失值資料列；目前保留 {len(data):,} 筆。")
        if restore_col.button(
            "還原原始資料",
            key="restore-original-data",
            width="stretch",
        ):
            data = st.session_state["original_data"].copy()
            st.session_state["analysis_data"] = data
            st.success(f"已還原「{source}」的原始資料，共 {len(data):,} 筆。")

        st.subheader("資料明細")
        st.dataframe(data, width="stretch", height=440, hide_index=True)
        profile = pd.DataFrame(
            {
                "資料型態": data.dtypes.astype(str),
                "有效值": data.notna().sum(),
                "缺失值": data.isna().sum(),
                "唯一值": data.nunique(dropna=True),
            }
        )
        with st.expander("欄位與缺失值摘要"):
            st.dataframe(profile, width="stretch")
        numbers = numeric_columns(data)

    data = st.session_state["analysis_data"]
    source = st.session_state["dataset_source"]
    numbers = numeric_columns(data)
    if data.empty:
        st.error("目前資料沒有資料列，請回到「匯入資料與明細」還原或重新匯入資料。")
        st.stop()

    with tabs[1]:
        st.caption(f"分析資料：{source}　·　{len(data):,} 筆")
        render_descriptive(data, numbers)
        with st.expander("其他參數與無母數檢定、相關分析"):
            test = st.selectbox(
                "統計方法",
                [
                    "Welch t-test",
                    "Mann–Whitney U（無母數二組）",
                    "One-way ANOVA",
                    "Kruskal–Wallis（無母數多組）",
                    "Pearson 相關分析",
                    "Spearman 等級相關",
                ],
                key="test-choice",
            )
            if test == "Welch t-test":
                render_welch(data, numbers)
            elif test == "Mann–Whitney U（無母數二組）":
                render_mann_whitney(data, numbers)
            elif test == "One-way ANOVA":
                render_anova(data, numbers)
            elif test == "Kruskal–Wallis（無母數多組）":
                render_kruskal(data, numbers)
            elif test == "Pearson 相關分析":
                render_pearson(data, numbers)
            else:
                render_spearman(data, numbers)
            st.caption("p 值為原始檢定 p 值，未做多重比較校正；請依研究設計檢查檢定假設。")

    with tabs[2]:
        st.caption(f"分析資料：{source}　·　{len(data):,} 筆")
        test = st.radio(
            "卡方分析方法",
            ["卡方獨立性檢定", "Fisher 精確檢定（2×2）"],
            horizontal=True,
            key="categorical-test-choice",
        )
        if test == "卡方獨立性檢定":
            render_chi_square(data)
        else:
            render_fisher(data)
        st.caption("小樣本或預期次數偏低時，2×2 列聯表可選用 Fisher 精確檢定。")

    with tabs[3]:
        st.caption(f"分析資料：{source}　·　{len(data):,} 筆")
        render_survival(data, numbers, palette, font, font_size, int(dpi))
        st.divider()
        render_cox(data, numbers, palette, font, font_size, int(dpi))

    with tabs[4]:
        st.caption(f"分析資料：{source}　·　{len(data):,} 筆")
        render_plot(data, numbers, palette, font, font_size, int(dpi))
        st.divider()
        st.subheader("ROC 曲線")
        render_roc(data, numbers, palette, font, font_size, int(dpi))


if __name__ == "__main__":
    main()
