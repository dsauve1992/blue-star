import math
import sys
from pathlib import Path

import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).parent.parent))

from technical_analysis import calculate_adr_percentage, calculate_ema, calculate_sma


def test_sma_is_nan_until_window_fills_then_exact_mean():
    result = calculate_sma(pd.Series([1.0, 2.0, 3.0, 4.0, 10.0]), 3)

    assert math.isnan(result[0])
    assert math.isnan(result[1])
    assert result[2:].tolist() == pytest.approx([2.0, 3.0, 17 / 3])


def test_ema_weights_history_with_adjust_true():
    result = calculate_ema(pd.Series([0.0, 4.0, 8.0, 4.0]), 3)

    assert result.tolist() == pytest.approx([0.0, 8 / 3, 40 / 7, 4.8])


def test_adr_percentage_is_rolling_mean_of_range_over_close():
    df = pd.DataFrame(
        {
            "high": [12.0, 15.0, 9.0],
            "low": [10.0, 10.0, 6.0],
            "close": [10.0, 10.0, 12.0],
        }
    )

    result = calculate_adr_percentage(df, 2)

    assert math.isnan(result[0])
    assert result[1:].tolist() == pytest.approx([35.0, 37.5])
