CREATE TABLE grading_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    question TEXT NOT NULL,
    standard_answer TEXT NOT NULL,
    grading_criteria TEXT NOT NULL,
    student_answer TEXT NOT NULL,
    ai_result TEXT NOT NULL,
    is_correct INTEGER NOT NULL,
    score TEXT NOT NULL,
    primary_error_tag TEXT NOT NULL,
    confidence INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  , teacher_is_correct INTEGER, teacher_score TEXT, teacher_primary_error_tag TEXT, teacher_secondary_error_tag TEXT, teacher_note TEXT, review_status TEXT NOT NULL DEFAULT 'pending', reviewed_at TEXT, student_name TEXT NOT NULL DEFAULT '', student_id INTEGER, question_id INTEGER, homework_id INTEGER, class_id INTEGER, image_url TEXT);
CREATE TABLE sqlite_sequence(name,seq);
CREATE TABLE review_packages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    grading_record_id INTEGER NOT NULL UNIQUE,
    correction_task TEXT NOT NULL,
    same_type_questions TEXT NOT NULL,
    variant_questions TEXT NOT NULL,
    retest_question TEXT NOT NULL,
    teacher_usage_note TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')), status TEXT NOT NULL DEFAULT 'draft', completion_status TEXT, retest_result TEXT, mastery_status TEXT,
    FOREIGN KEY (grading_record_id) REFERENCES grading_records(id) ON DELETE CASCADE
  );
CREATE TABLE parent_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_name TEXT NOT NULL,
    record_ids TEXT NOT NULL,
    period TEXT NOT NULL,
    ai_draft TEXT NOT NULL DEFAULT '',
    final_content TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  , sent_at TEXT, sent_by TEXT DEFAULT '', homework_id INTEGER, submission_id INTEGER, source_data_json TEXT DEFAULT '', error_message TEXT DEFAULT '', report_type TEXT NOT NULL DEFAULT 'single', share_token TEXT DEFAULT '', parent_viewed_at TEXT, parent_feedback TEXT, parent_feedback_at TEXT, teacher_reply TEXT, teacher_reply_at TEXT, delivery_method TEXT, delivery_attempted_at TEXT, delivery_success INTEGER, delivery_error TEXT, archived INTEGER NOT NULL DEFAULT 0, owner_teacher_id INTEGER);
CREATE TABLE classes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT '',
    grade TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  , description TEXT NOT NULL DEFAULT '', archived INTEGER NOT NULL DEFAULT 0, owner_teacher_id INTEGER);
CREATE TABLE students (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    class_id INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')), parent_view_code TEXT DEFAULT '', parent_email TEXT, archived INTEGER NOT NULL DEFAULT 0, owner_teacher_id INTEGER,
    FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE SET NULL
  );
CREATE TABLE questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    subject TEXT NOT NULL DEFAULT '',
    grade TEXT NOT NULL DEFAULT '',
    knowledge_point TEXT NOT NULL DEFAULT '',
    question_text TEXT NOT NULL,
    standard_answer TEXT NOT NULL,
    grading_criteria TEXT NOT NULL,
    difficulty INTEGER NOT NULL DEFAULT 3,
    common_errors TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  , status TEXT NOT NULL DEFAULT 'active', class_id INTEGER, archived INTEGER NOT NULL DEFAULT 0, owner_teacher_id INTEGER);
CREATE TABLE homeworks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    class_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    question_ids TEXT NOT NULL DEFAULT '[]',
    due_at TEXT,
    status TEXT NOT NULL DEFAULT 'draft',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE
  );
CREATE TABLE homework_submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    homework_id INTEGER NOT NULL,
    student_id INTEGER NOT NULL,
    question_id INTEGER NOT NULL,
    grading_record_id INTEGER,
    status TEXT NOT NULL DEFAULT 'submitted',
    submitted_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (homework_id) REFERENCES homeworks(id) ON DELETE CASCADE,
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
    FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE,
    FOREIGN KEY (grading_record_id) REFERENCES grading_records(id) ON DELETE SET NULL,
    UNIQUE(homework_id, student_id, question_id)
  );
CREATE TABLE homework_images (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_name TEXT NOT NULL DEFAULT '',
    class_id INTEGER,
    subject TEXT NOT NULL DEFAULT '',
    knowledge_point TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL,
    teacher_note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );
CREATE TABLE assignments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    class_name TEXT NOT NULL DEFAULT '',
    subject TEXT NOT NULL DEFAULT '',
    knowledge_point TEXT NOT NULL DEFAULT '',
    question TEXT NOT NULL DEFAULT '',
    standard_answer TEXT NOT NULL DEFAULT '',
    grading_criteria TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );
CREATE TABLE assignment_images (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    assignment_id INTEGER NOT NULL,
    student_name TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL,
    recognition_status TEXT NOT NULL DEFAULT 'pending',
    recognized_answer TEXT NOT NULL DEFAULT '',
    recognition_confidence INTEGER DEFAULT 0,
    recognition_note TEXT NOT NULL DEFAULT '',
    teacher_confirmed_answer TEXT NOT NULL DEFAULT '',
    confirm_status TEXT NOT NULL DEFAULT 'pending',
    grading_record_id INTEGER,
    grading_status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (assignment_id) REFERENCES assignments(id) ON DELETE CASCADE,
    FOREIGN KEY (grading_record_id) REFERENCES grading_records(id) ON DELETE SET NULL
  );
CREATE TABLE objective_homeworks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    class_id INTEGER NOT NULL,
    subject TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'published',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')), deadline TEXT, published_at TEXT, archived INTEGER NOT NULL DEFAULT 0, owner_teacher_id INTEGER,
    FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE
  );
CREATE TABLE objective_questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    homework_id INTEGER NOT NULL,
    question_type TEXT NOT NULL,
    question_text TEXT NOT NULL,
    options TEXT DEFAULT '[]',
    standard_answer TEXT NOT NULL,
    acceptable_answers TEXT DEFAULT '',
    knowledge_point TEXT DEFAULT '',
    explanation TEXT DEFAULT '',
    score REAL NOT NULL DEFAULT 0,
    order_index INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (homework_id) REFERENCES objective_homeworks(id) ON DELETE CASCADE
  );
CREATE TABLE objective_submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    homework_id INTEGER NOT NULL,
    student_name TEXT NOT NULL,
    total_score REAL NOT NULL DEFAULT 0,
    max_score REAL NOT NULL DEFAULT 0,
    submitted_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (homework_id) REFERENCES objective_homeworks(id) ON DELETE CASCADE
  );
CREATE TABLE objective_answers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    submission_id INTEGER NOT NULL,
    question_id INTEGER NOT NULL,
    student_answer TEXT DEFAULT '',
    is_correct INTEGER NOT NULL DEFAULT 0,
    score REAL NOT NULL DEFAULT 0,
    standard_answer TEXT NOT NULL,
    knowledge_point TEXT DEFAULT '', teacher_is_correct INTEGER, teacher_score REAL, teacher_note TEXT DEFAULT '', review_status TEXT NOT NULL DEFAULT 'pending',
    FOREIGN KEY (submission_id) REFERENCES objective_submissions(id) ON DELETE CASCADE,
    FOREIGN KEY (question_id) REFERENCES objective_questions(id) ON DELETE CASCADE
  );
CREATE TABLE objective_review_packages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    answer_id INTEGER NOT NULL UNIQUE,
    correction_task TEXT NOT NULL,
    same_type_questions TEXT NOT NULL DEFAULT '[]',
    variant_questions TEXT NOT NULL DEFAULT '[]',
    retest_question TEXT NOT NULL DEFAULT '{}',
    teacher_usage_note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (answer_id) REFERENCES objective_answers(id) ON DELETE CASCADE
  );
CREATE TABLE wrong_question_analyses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    answer_id INTEGER NOT NULL UNIQUE,
    test_point TEXT NOT NULL DEFAULT '',
    correct_thinking TEXT NOT NULL DEFAULT '',
    mistake_reason TEXT NOT NULL DEFAULT '',
    problem_reflected TEXT NOT NULL DEFAULT '',
    study_suggestion TEXT NOT NULL DEFAULT '',
    student_message TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')), viewed_at TEXT DEFAULT '', primary_error_reason TEXT DEFAULT '', secondary_error_reason TEXT DEFAULT '', error_reason_explanation TEXT DEFAULT '', error_reason_confidence INTEGER DEFAULT 0, error_reason_source TEXT DEFAULT 'ai', teacher_confirmed_error_reason TEXT DEFAULT '',
    FOREIGN KEY (answer_id) REFERENCES objective_answers(id) ON DELETE CASCADE
  );
CREATE TABLE practice_questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    answer_id INTEGER NOT NULL,
    question_type TEXT NOT NULL,
    question_text TEXT NOT NULL,
    options TEXT DEFAULT '[]',
    standard_answer TEXT NOT NULL,
    acceptable_answers TEXT DEFAULT '',
    explanation TEXT DEFAULT '',
    knowledge_point TEXT DEFAULT '',
    difficulty INTEGER NOT NULL DEFAULT 3,
    order_index INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (answer_id) REFERENCES objective_answers(id) ON DELETE CASCADE
  );
CREATE TABLE practice_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    answer_id INTEGER NOT NULL,
    student_answer_1 TEXT DEFAULT '',
    student_answer_2 TEXT DEFAULT '',
    student_answer_3 TEXT DEFAULT '',
    correct_count INTEGER NOT NULL DEFAULT 0,
    total_count INTEGER NOT NULL DEFAULT 3,
    details TEXT DEFAULT '[]',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (answer_id) REFERENCES objective_answers(id) ON DELETE CASCADE
  );
CREATE TABLE report_templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    tone TEXT NOT NULL DEFAULT '',
    prompt_text TEXT NOT NULL DEFAULT '',
    is_default INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  , owner_teacher_id INTEGER);
CREATE TABLE student_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
  );
CREATE TABLE student_ai_profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    parent_summary TEXT NOT NULL DEFAULT '',
    teacher_suggestion TEXT NOT NULL DEFAULT '',
    priority_knowledge_points TEXT NOT NULL DEFAULT '[]',
    next_actions TEXT NOT NULL DEFAULT '[]',
    generated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
  );
CREATE TABLE error_reason_tags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    is_default INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );
CREATE TABLE follow_up_tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_type TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    student_id INTEGER,
    student_name TEXT DEFAULT '',
    class_id INTEGER,
    class_name TEXT DEFAULT '',
    homework_id INTEGER,
    submission_id INTEGER,
    knowledge_point TEXT DEFAULT '',
    error_reason TEXT DEFAULT '',
    related_entity_type TEXT DEFAULT '',
    related_entity_id INTEGER,
    priority TEXT NOT NULL DEFAULT 'medium',
    status TEXT NOT NULL DEFAULT 'pending',
    suggested_action TEXT DEFAULT '',
    generated_by TEXT NOT NULL DEFAULT 'rule',
    due_date TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT,
    completed_at TEXT,
    completed_note TEXT
  , archived INTEGER NOT NULL DEFAULT 0, owner_teacher_id INTEGER);
CREATE TABLE class_teaching_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    class_id INTEGER,
    class_name TEXT DEFAULT '',
    subject TEXT DEFAULT '',
    report_scope TEXT NOT NULL DEFAULT 'class_period',
    homework_id INTEGER,
    start_date TEXT,
    end_date TEXT,
    source_data_json TEXT DEFAULT '',
    ai_result_json TEXT DEFAULT '',
    content TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT,
    reviewed_at TEXT
  , archived INTEGER NOT NULL DEFAULT 0, owner_teacher_id INTEGER);
CREATE TABLE exam_imports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    file_name TEXT NOT NULL,
    file_type TEXT NOT NULL,
    file_path TEXT NOT NULL DEFAULT '',
    subject TEXT NOT NULL DEFAULT '',
    grade TEXT NOT NULL DEFAULT '',
    class_id INTEGER,
    class_name TEXT NOT NULL DEFAULT '',
    raw_text TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'uploaded',
    error_message TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  , note TEXT NOT NULL DEFAULT '', images_html TEXT NOT NULL DEFAULT '', images_dir TEXT NOT NULL DEFAULT '', archived INTEGER NOT NULL DEFAULT 0, owner_teacher_id INTEGER);
CREATE TABLE imported_questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    exam_import_id INTEGER NOT NULL,
    order_index INTEGER NOT NULL DEFAULT 0,
    question_type TEXT NOT NULL DEFAULT 'unknown',
    question_text TEXT NOT NULL DEFAULT '',
    options TEXT NOT NULL DEFAULT '[]',
    standard_answer TEXT NOT NULL DEFAULT '',
    explanation TEXT NOT NULL DEFAULT '',
    knowledge_point TEXT NOT NULL DEFAULT '',
    difficulty TEXT NOT NULL DEFAULT 'medium',
    source_text TEXT NOT NULL DEFAULT '',
    is_selected INTEGER NOT NULL DEFAULT 0,
    teacher_edited INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (exam_import_id) REFERENCES exam_imports(id) ON DELETE CASCADE
  );
CREATE TABLE generated_similar_questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_imported_question_id INTEGER NOT NULL,
    exam_import_id INTEGER NOT NULL,
    question_type TEXT NOT NULL DEFAULT 'choice',
    question_text TEXT NOT NULL DEFAULT '',
    options TEXT NOT NULL DEFAULT '[]',
    standard_answer TEXT NOT NULL DEFAULT '',
    acceptable_answers TEXT NOT NULL DEFAULT '',
    explanation TEXT NOT NULL DEFAULT '',
    knowledge_point TEXT NOT NULL DEFAULT '',
    difficulty TEXT NOT NULL DEFAULT 'medium',
    similarity_note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (source_imported_question_id) REFERENCES imported_questions(id) ON DELETE CASCADE,
    FOREIGN KEY (exam_import_id) REFERENCES exam_imports(id) ON DELETE CASCADE
  );
CREATE TABLE wrong_question_chat (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    answer_id INTEGER NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
CREATE INDEX idx_wrong_question_chat_answer ON wrong_question_chat(answer_id, id);
CREATE TABLE teachers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    email TEXT,
    display_name TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    is_admin INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
CREATE INDEX idx_teachers_username ON teachers(username);
CREATE INDEX idx_teachers_email ON teachers(email);
CREATE TABLE teacher_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    teacher_id INTEGER NOT NULL,
    token TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    user_agent TEXT,
    ip TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
CREATE INDEX idx_teacher_sessions_token ON teacher_sessions(token);
CREATE INDEX idx_teacher_sessions_teacher ON teacher_sessions(teacher_id);
CREATE TABLE password_reset_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    teacher_id INTEGER NOT NULL,
    token TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    used INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
CREATE INDEX idx_reset_tokens_token ON password_reset_tokens(token);
CREATE TABLE answer_sheets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    template_id TEXT NOT NULL UNIQUE,
    paper_name TEXT NOT NULL,
    config_json TEXT NOT NULL,
    layout_version TEXT NOT NULL DEFAULT 'v1',
    owner_teacher_id INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
CREATE INDEX idx_answer_sheets_owner ON answer_sheets(owner_teacher_id);
CREATE INDEX idx_answer_sheets_template_id ON answer_sheets(template_id);
CREATE TABLE answer_sheet_scans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    answer_sheet_id INTEGER NOT NULL,
    student_id INTEGER,
    student_name TEXT,
    photo_path TEXT NOT NULL,
    qr_decoded TEXT,
    recognized_answers TEXT NOT NULL,
    score INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'done',
    error_message TEXT,
    owner_teacher_id INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    FOREIGN KEY (answer_sheet_id) REFERENCES answer_sheets(id) ON DELETE CASCADE
  );
CREATE INDEX idx_sheet_scans_sheet ON answer_sheet_scans(answer_sheet_id);
CREATE INDEX idx_sheet_scans_owner ON answer_sheet_scans(owner_teacher_id);
CREATE TABLE lesson_preps (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    paper_name TEXT NOT NULL,
    subject TEXT DEFAULT '',
    grade TEXT DEFAULT '',
    material_type TEXT DEFAULT '',
    lesson_summary TEXT DEFAULT '',
    items_json TEXT NOT NULL,           -- LessonItem 数组，每项含 is_key / deep_analysis
    answer_key_json TEXT,                -- 教师额外上传的答案/解析（可选）
    teacher_notes TEXT DEFAULT '',
    class_id INTEGER,
    class_name TEXT DEFAULT '',
    owner_teacher_id INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
CREATE INDEX idx_lesson_preps_owner ON lesson_preps(owner_teacher_id);
CREATE INDEX idx_lesson_preps_class ON lesson_preps(class_id);
