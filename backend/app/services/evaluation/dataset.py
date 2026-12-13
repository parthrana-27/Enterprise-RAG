import json
import os
from typing import Any, Dict

DEFAULT_DATASET_PATH = os.path.abspath(
    os.path.join(
        os.path.dirname(__file__), "..", "..", "..", "..", "evals", "golden_dataset.json"
    )
)


def load_golden_dataset(dataset_path: str = DEFAULT_DATASET_PATH) -> Dict[str, Any]:
    """Loads the golden evaluation corpus and QA benchmark cases."""
    with open(dataset_path, "r", encoding="utf-8") as f:
        data = json.load(f)
    return data
