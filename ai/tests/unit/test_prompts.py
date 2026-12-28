from __future__ import annotations

import json
import re

import pytest

from app.core.prompts import PromptLibrary, load_prompts


def shape(prompt: str) -> dict:
    return json.loads(re.search(r"\{.*\}", prompt, re.DOTALL).group(0))


def test_both_prompts_ask_for_the_same_values():
    first, check = shape(load_prompts().first_read()), shape(load_prompts().check_read())
    assert set(first) == set(check)
    assert set(first["lines"][0]) - {"description"} == set(check["lines"][0])


def test_both_prompts_carry_the_rules():
    for prompt in (load_prompts().first_read(), load_prompts().check_read()):
        assert "Do not guess." in prompt
        assert "even if the\n  invoice does not add up" in prompt
        assert "{rules}" not in prompt


def test_a_missing_placeholder_is_an_error():
    with pytest.raises(KeyError, match="rules"):
        PromptLibrary({"x": "hello {rules}"}).render("x")
