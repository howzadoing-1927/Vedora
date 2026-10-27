"""Label each question on a published Science worksheet.

The class stays Science. The stored label chooses the corrector at marking time.
Biology uses the chemistry corrector until a biology pack exists; the label stays biology.
"""

from __future__ import annotations

import asyncio
from typing import Literal

from pydantic import BaseModel

from app.llm import solver_deployment, structured

ScienceStream = Literal["physics", "chemistry", "biology"]

_CLASSIFY_PROMPT = """You sort one school science question into exactly one stream.

Return JSON only:
{"stream": "physics" or "chemistry" or "biology"}

Rules:
- physics: motion, force, light, electricity, heat, sound, magnetism, energy, measurement of physical quantities.
- chemistry: substances, reactions, acids, bases, metals, atoms when the question is about matter and its changes, air and water as chemical topics.
- biology: living things, plants, animals, the human body, cells, food and health, reproduction, environment as a life-science topic.
- Choose the closest stream. Do not explain.

Question:
{question}
"""


class _StreamOutput(BaseModel):
    stream: ScienceStream


class ScienceClassifyItem(BaseModel):
    questionNumber: str
    question: str


class ScienceClassifyResult(BaseModel):
    questionNumber: str
    stream: ScienceStream


async def _one(item: ScienceClassifyItem, semaphore: asyncio.Semaphore) -> ScienceClassifyResult:
    prompt = _CLASSIFY_PROMPT.replace("{question}", item.question)
    deployment, api_version = solver_deployment()
    async with semaphore:
        output = await structured(
            prompt,
            _StreamOutput,
            deployment=deployment,
            api_version=api_version,
        )
    return ScienceClassifyResult(questionNumber=item.questionNumber, stream=output.stream)


async def classify_science_questions(items: list[ScienceClassifyItem]) -> list[ScienceClassifyResult]:
    if not items:
        return []
    semaphore = asyncio.Semaphore(5)
    return list(await asyncio.gather(*(_one(item, semaphore) for item in items)))
