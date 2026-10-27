from app.ocr import _prompt_for_document_type, build_answer_sheet_ocr_prompt
from app.prompt_pack import MATH_PACK, PHYSICS_PACK, prompts_for
from app.subject import corrector_subject, marking_subject_for_stream, normalize_subject


def test_normalize_subject_aliases():
    assert normalize_subject("Maths") == "math"
    assert normalize_subject("Mathematics") == "math"
    assert normalize_subject("SCIENCE") == "science"
    assert normalize_subject("physics") == "physics"
    assert normalize_subject("Chemistry") == "chemistry"
    assert normalize_subject("chem") == "chemistry"
    assert normalize_subject("") is None
    assert normalize_subject("history") is None


def test_science_stream_selects_the_matching_corrector():
    assert marking_subject_for_stream("physics") == "physics"
    assert marking_subject_for_stream("chemistry") == "chemistry"
    assert marking_subject_for_stream("biology") == "chemistry"


def test_corrector_subject_maps_science_to_physics_pack():
    assert corrector_subject("physics") == "physics"
    assert corrector_subject("science") == "physics"
    assert corrector_subject("SCIENCE") == "physics"
    assert corrector_subject("math") == "math"
    assert corrector_subject("Mathematics") == "math"
    assert corrector_subject(None) == "math"
    assert corrector_subject("history") == "math"
    assert corrector_subject("chemistry") == "chemistry"
    assert corrector_subject("chem") == "chemistry"
    assert corrector_subject("biology") == "chemistry"
    assert corrector_subject("bio") == "chemistry"


def test_prompts_for_keeps_maths_pack_by_default():
    math_pack = prompts_for(None)
    assert "math image" in math_pack.ocr
    assert "CBSE maths question paper" in math_pack.question_extract
    assert "mathematics teacher" in math_pack.solver
    assert "maths question-paper figure" in math_pack.describe
    assert math_pack is prompts_for("math")
    assert "CBSE Mathematics answer sheet" in math_pack.answer_sheet_ocr
    assert "CBSE maths answer sheet" in math_pack.answer_extract
    assert "mathematics examiner" in math_pack.method_align
    assert "mathematics examiner" in math_pack.ai_marking


def test_prompts_for_selects_physics_pack_for_science_and_physics():
    physics = prompts_for("physics")
    science = prompts_for("science")
    assert physics is PHYSICS_PACK
    assert science is PHYSICS_PACK
    assert "physics question paper" in physics.ocr.lower()
    assert "SI units" in physics.ocr
    assert "CBSE physics question paper" in physics.question_extract
    assert "physics teacher" in physics.solver
    assert "physics question-paper figure" in physics.describe
    assert "math image" not in physics.ocr
    assert "mathematics teacher" not in physics.solver
    assert "CORRECT PHYSICS" in physics.answer_sheet_ocr
    assert "Physics/Science answer sheet" in physics.answer_sheet_ocr
    assert "CBSE physics answer sheet" in physics.answer_extract
    assert "physics examiner" in physics.method_align
    assert "physics examiner" in physics.ai_marking
    assert "mathematics examiner" not in physics.method_align
    assert "mathematics examiner" not in physics.ai_marking
    assert "kirchhoff_loop" in physics.method_align
    assert "Do not mark this as if it were a mathematics paper" in physics.ai_marking


def test_prompts_for_selects_chemistry_question_prompts():
    chemistry = prompts_for("chemistry")
    assert chemistry is prompts_for("chem")
    assert chemistry is prompts_for("chemistry", language="hi")
    assert "CBSE chemistry question paper" in chemistry.ocr
    assert "\\ce" in chemistry.question_transcribe
    assert "Do NOT describe" in chemistry.question_transcribe
    assert "physics question paper" not in chemistry.ocr.lower()
    assert chemistry is not prompts_for("physics")
    assert "\\ce" in chemistry.solver
    assert "finalAnswer" in chemistry.solver
    assert "not part of question-paper transcription" not in chemistry.solver
    assert "{max_marks}" in chemistry.ai_marking
    assert "selected letter" in chemistry.ai_marking
    assert "{official_answer_key}" in chemistry.method_align


def test_sol_prompt_replaces_the_mini_answer_sheet_prompt(monkeypatch):
    from app.llm import settings

    monkeypatch.setattr(settings, "math_ocr_deployment", "gpt-5.4-mini")
    assert "TRANSCRIBE INK ONLY" in _prompt_for_document_type("answer_sheet")
    monkeypatch.setattr(settings, "math_ocr_deployment", "gpt-6.1-sol")
    sol = _prompt_for_document_type(
        "answer_sheet",
        question_stems=[{"questionNumber": "4", "question": "stem text"}],
    )
    assert sol.startswith("You are a document transcriber for handwritten mathematics")
    assert "Do not put them inside" in sol
    assert "stem text" in sol
    assert "TRANSCRIBE INK ONLY" not in sol
    physics_on_sol = _prompt_for_document_type(
        "answer_sheet",
        question_stems=[{"questionNumber": "4", "question": "Find the field"}],
        subject="physics",
    )
    assert "CORRECT PHYSICS" in physics_on_sol
    assert "Find the field" in physics_on_sol
    assert not physics_on_sol.startswith(
        "You are a document transcriber for handwritten mathematics"
    )
    chemistry_on_sol = _prompt_for_document_type(
        "answer_sheet",
        question_stems=[{"questionNumber": "4", "question": "Balance the equation"}],
        subject="chemistry",
    )
    assert "Do not solve the chemistry" in chemistry_on_sol
    assert "Balance the equation" in chemistry_on_sol
    assert not chemistry_on_sol.startswith(
        "You are a document transcriber for handwritten mathematics"
    )
    biology_on_sol = _prompt_for_document_type(
        "answer_sheet",
        subject="biology",
    )
    assert "Do not solve the chemistry" in biology_on_sol
    science_on_sol = _prompt_for_document_type(
        "answer_sheet",
        question_stems=[{"questionNumber": "4", "question": "Find the field"}],
        subject="science",
    )
    assert "CORRECT PHYSICS" in science_on_sol
    assert not science_on_sol.startswith(
        "You are a document transcriber for handwritten mathematics"
    )
    assert _prompt_for_document_type("default").startswith("Convert this math image")
    monkeypatch.setattr(settings, "math_ocr_deployment", "gpt-5.4-mini")
    assert "TRANSCRIBE INK ONLY" in _prompt_for_document_type("answer_sheet")


def test_question_paper_ocr_prompt_follows_subject(monkeypatch):
    from app.llm import settings

    monkeypatch.setattr(settings, "math_ocr_deployment", "gpt-5.4-mini")
    assert "math image" in _prompt_for_document_type("default")
    assert "physics question paper" in _prompt_for_document_type("default", subject="physics").lower()
    physics_sheet = _prompt_for_document_type("answer_sheet", subject="physics")
    maths_sheet = _prompt_for_document_type("answer_sheet")
    assert "Physics/Science answer sheet" in physics_sheet
    assert "CORRECT PHYSICS" in physics_sheet
    assert "CBSE Mathematics answer sheet" in maths_sheet
    assert "CORRECT MATHS" in maths_sheet
    assert "physics question paper" not in physics_sheet.lower()


def test_homework_prompt_contracts_stay_in_sync():
    for pack in (MATH_PACK, PHYSICS_PACK):
        assert "{questions_json}" in pack.answer_sheet_ocr
        assert "[STRIKE]" in pack.answer_sheet_ocr
        assert "[DIAGRAM]" in pack.answer_sheet_ocr
        assert "CHANNEL vs CONTENT" in pack.answer_sheet_ocr
        assert "{questions_json}" in pack.answer_extract
        assert "[STRIKE]" in pack.answer_extract
        assert "[DIAGRAM]" in pack.answer_extract
        assert "CHANNEL vs CONTENT" in pack.answer_extract
        assert "{class_level}" in pack.method_align
        assert "{max_marks}" in pack.method_align
        assert "multiple of 0.5" in pack.method_align
        assert "{class_level}" in pack.ai_marking
        assert "{student_work}" in pack.ai_marking
        assert "{student_answer}" in pack.ai_marking
        assert "0.5" in pack.ai_marking


def test_build_answer_sheet_ocr_prompt_follows_subject():
    physics = build_answer_sheet_ocr_prompt([{"questionNumber": "1", "question": "Find g"}], subject="physics")
    maths = build_answer_sheet_ocr_prompt([{"questionNumber": "1", "question": "Find x"}])
    assert "CORRECT PHYSICS" in physics
    assert "Find g" in physics
    assert "mathematics examiner" not in physics.lower()
    assert "CORRECT MATHS" in maths
    assert "Find x" in maths


def test_transcribe_prompts_keep_case_study_sub_mcq_rules_in_sync():
    for pack in (MATH_PACK, PHYSICS_PACK, prompts_for("math"), prompts_for("physics")):
        assert "Case-study sub-MCQs" in pack.question_transcribe
        assert "single letter A, B, C or D" in pack.question_transcribe


def test_prompts_for_hindi_swaps_extraction_and_maths_grading():
    hindi = prompts_for("math", language="hi")
    math_pack = prompts_for("math")
    assert hindi is not math_pack
    assert "Hindi" in hindi.ocr or "Devanagari" in hindi.ocr
    assert "अथवा" in hindi.question_transcribe
    assert "(क)" in hindi.question_transcribe
    assert prompts_for("math", language="en").question_transcribe == math_pack.question_transcribe
    assert prompts_for("math").solver == math_pack.solver
    assert prompts_for("math").ai_marking == math_pack.ai_marking

    assert hindi.solver != math_pack.solver
    assert "simple English" not in hindi.solver
    assert "Devanagari" in hindi.solver
    assert hindi.answer_sheet_ocr != math_pack.answer_sheet_ocr
    assert "प्रश्न" in hindi.answer_sheet_ocr
    assert "{questions_json}" in hindi.answer_sheet_ocr
    assert "[STRIKE]" in hindi.answer_sheet_ocr
    assert "[DIAGRAM]" in hindi.answer_sheet_ocr
    assert "CHANNEL vs CONTENT" in hindi.answer_sheet_ocr
    assert hindi.answer_extract != math_pack.answer_extract
    assert "अथवा" in hindi.answer_extract
    assert "{questions_json}" in hindi.answer_extract
    assert hindi.method_align != math_pack.method_align
    assert "दिया है" in hindi.method_align
    assert "Your job is NOT to mark yet. You must:" in hindi.method_align
    assert "Return JSON only matching this schema:" in hindi.method_align
    assert "multiple of 0.5" in hindi.method_align
    assert hindi.ai_marking != math_pack.ai_marking
    assert "Devanagari" in hindi.ai_marking
    assert "{student_work}" in hindi.ai_marking
    assert "0.5" in hindi.ai_marking

    physics_hi = prompts_for("physics", language="hi")
    assert physics_hi.solver == PHYSICS_PACK.solver
    assert physics_hi.ai_marking == PHYSICS_PACK.ai_marking
    assert physics_hi.method_align == PHYSICS_PACK.method_align
    assert physics_hi.answer_sheet_ocr == PHYSICS_PACK.answer_sheet_ocr

    assert "प्रश्न" not in math_pack.solver
    assert "अथवा" not in math_pack.ai_marking
    import inspect
    import app.prompts_hindi as hindi_prompts

    hindi_source = inspect.getsource(hindi_prompts)
    assert "from app.prompts import" not in hindi_source
    assert "from app.ai_marking import" not in hindi_source
    assert ".replace(" not in hindi_source

    from app.pipeline import MARKING_CONCURRENCY, marking_timeout_seconds

    assert marking_timeout_seconds(10, language=None, subject="math", base_seconds=300) == 300
    assert marking_timeout_seconds(10, language="en", subject="math", base_seconds=300) == 300
    assert marking_timeout_seconds(10, language="hi", subject="physics", base_seconds=300) == 300
    hindi_budget = marking_timeout_seconds(10, language="hi", subject="math", base_seconds=300)
    expected = min(20 * 60, max(300, 90 * 10 / max(MARKING_CONCURRENCY, 1)))
    assert hindi_budget == expected
