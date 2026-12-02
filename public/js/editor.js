import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import {
    collection,
    deleteDoc,
    doc,
    getDoc,
    getDocs,
    getFirestore,
    query,
    serverTimestamp,
    setDoc,
    where
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";
import { firebaseConfig } from "./config.js";
import { checkTeacherFresh } from "./catalog.js";
import { buildQuestionFile, parseQuestionFile } from "./question-file.js";
import { THEMES, FONTS, DEFAULT_THEME, applyThemeTo, normalizeTheme, compressLogo } from "./theme.js";
import { compressImage, showImage } from "./question-image.js";

// 개인 문제는 1단계에서 만든 교사만 본다. 공개 여부는 교사 인증 뒤 2단계에서 정한다.
const PRIVATE = "private";
const MAX_PROMPT = 200;
const MAX_EXPLANATION = 300;
const MIN_CHOICES = 2;
const MAX_CHOICES = 5;

const auth = getAuth(initializeApp(firebaseConfig));
const db = getFirestore(auth.app);

const el = (id) => document.getElementById(id);
const statusText = el("status");
const loginButton = el("login");
const logoutButton = el("logout");
const editorSection = el("editor");
const deniedText = el("denied");
const formTitle = el("form-title");
const levelSelect = el("level");
const subjectSelect = el("subject");
const typeSelect = el("type");
const promptInput = el("prompt");
const explanationInput = el("explanation");
const imageFile = el("image-file");
const imagePreview = el("image-preview");
const imageRemove = el("image-remove");
let imageData = "";

function setImageData(value) {
    imageData = value || "";
    showImage(imagePreview, imageData);
    imageRemove.hidden = !imageData;
    if (!imageData) {
        imageFile.value = "";
    }
}

imageFile.addEventListener("change", async () => {
    hideMessages();
    const file = imageFile.files?.[0];
    if (!file) {
        return;
    }
    try {
        setImageData(await compressImage(file));
    } catch (error) {
        setImageData("");
        showError(error.message || "그림을 불러오지 못했습니다.");
    }
});

imageRemove.addEventListener("click", () => setImageData(""));
const choiceCountSelect = el("choice-count");
const choiceInputs = el("choice-inputs");
const choicePart = el("choice-part");
const oxPart = el("ox-part");
const oxAnswer = el("ox-answer");
const shortPart = el("short-part");
const shortAnswers = el("short-answers");
const saveButton = el("save");
const resetButton = el("reset");
const formError = el("form-error");
const formOk = el("form-ok");
const listEl = el("list");
const listEmpty = el("list-empty");

const selectAllButton = el("select-all");
const selectNoneButton = el("select-none");
const selectedCount = el("selected-count");
const exportTitle = el("export-title");
const exportTime = el("export-time");
const exportPoints = el("export-points");
const decoSwatches = el("deco-swatches");
const decoFonts = el("deco-fonts");
const decoTitle = el("deco-title");
const decoLogo = el("deco-logo");
const decoLogoClear = el("deco-logo-clear");
const decoError = el("deco-error");
const decoPreview = el("deco-preview");
let deco = { ...DEFAULT_THEME };

function paintDeco() {
    deco = { ...deco, title: decoTitle.value };
    const theme = applyThemeTo(decoPreview, deco);
    const label = theme.title || "방 제목";
    el("pv-title").textContent = label;
    el("pv-title2").textContent = label;
    const logo = el("pv-logo");
    logo.hidden = !theme.logo;
    if (theme.logo) {
        logo.src = theme.logo;
    }
    decoLogoClear.hidden = !theme.logo;
    decoSwatches.replaceChildren(...THEMES.map((item) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "swatch";
        button.style.setProperty("--swatch", item.sky);
        button.setAttribute("aria-pressed", String(item.id === theme.id));
        button.textContent = item.name;
        button.addEventListener("click", () => { deco = { ...deco, id: item.id }; paintDeco(); });
        return button;
    }));
    decoFonts.replaceChildren(...FONTS.map((item) => {
        const button = document.createElement("button");
        button.type = "button";
        button.style.fontFamily = item.family;
        button.setAttribute("aria-pressed", String(item.id === theme.font));
        button.textContent = item.name;
        button.addEventListener("click", () => { deco = { ...deco, font: item.id }; paintDeco(); });
        return button;
    }));
}
decoTitle.addEventListener("input", paintDeco);
decoLogo.addEventListener("change", async () => {
    decoError.hidden = true;
    if (!decoLogo.files[0]) {
        return;
    }
    try {
        deco = { ...deco, logo: await compressLogo(decoLogo.files[0]) };
        paintDeco();
    } catch (error) {
        decoError.textContent = error.message;
        decoError.hidden = false;
    }
    decoLogo.value = "";
});
decoLogoClear.addEventListener("click", () => { deco = { ...deco, logo: "" }; paintDeco(); });
paintDeco();
const exportButton = el("export");
const exportError = el("export-error");
const exportOk = el("export-ok");

// 내보내기에 고른 문제 id. 목록을 다시 불러와도 고른 상태를 유지한다.
const selectedIds = new Set();
// 목록에 보이는 내 문제(저장 순서의 반대, 최근 수정이 위).
let myItems = [];

// 지금 수정 중인 문제 id. 없으면 새 문제다.
let editingId = null;
let currentUser = null;

// ---------- 로그인과 권한 ----------

loginButton.addEventListener("click", () => {
    signInWithPopup(auth, new GoogleAuthProvider()).catch((error) => showError(`로그인에 실패했습니다: ${error.message}`));
});

logoutButton.addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, async (user) => {
    currentUser = user;
    loginButton.hidden = Boolean(user);
    logoutButton.hidden = !user;
    editorSection.hidden = true;
    deniedText.hidden = true;

    if (!user) {
        statusText.textContent = "로그인하면 문제를 만들 수 있습니다.";
        return;
    }

    statusText.textContent = `${user.email} 로 로그인됨. 교사 확인 중...`;
    try {
        const isTeacher = await checkTeacherFresh(db, user);
        if (!isTeacher) {
            statusText.textContent = "";
            deniedText.hidden = false;
            return;
        }
        statusText.textContent = `${user.email} (교사)`;
        editorSection.hidden = false;
        resetForm();
        await loadMyQuestions();
    } catch (error) {
        statusText.textContent = `교사 확인에 실패했습니다: ${error.message}`;
    }
});

// ---------- 입력 칸 ----------

typeSelect.addEventListener("change", showPartForType);
choiceCountSelect.addEventListener("change", () => renderChoiceInputs());

function showPartForType() {
    const type = typeSelect.value;
    choicePart.hidden = type !== "choice";
    oxPart.hidden = type !== "ox";
    shortPart.hidden = type !== "short";
}

// 보기 칸을 선택한 개수만큼 다시 그린다. 이전에 쓴 보기 글과 정답 선택은 유지한다.
function renderChoiceInputs(keep = null) {
    const previous = keep ?? readChoiceState();
    const count = Number(choiceCountSelect.value);
    choiceInputs.replaceChildren();

    for (let index = 0; index < count; index += 1) {
        const row = document.createElement("div");
        row.className = "choice-row";

        const radio = document.createElement("input");
        radio.type = "radio";
        radio.name = "correct";
        radio.value = String(index);
        radio.checked = previous.correctIndex === index;

        const text = document.createElement("input");
        text.type = "text";
        text.placeholder = `${index + 1}번 보기`;
        text.value = previous.choices[index] ?? "";
        text.dataset.index = String(index);

        row.append(radio, text);
        choiceInputs.append(row);
    }
}

// 현재 화면의 보기 글과 정답 번호를 읽는다.
function readChoiceState() {
    const texts = [...choiceInputs.querySelectorAll("input[type=text]")].map((input) => input.value);
    const checked = choiceInputs.querySelector("input[type=radio]:checked");
    return {
        choices: texts,
        correctIndex: checked ? Number(checked.value) : null
    };
}

// ---------- 저장 ----------

saveButton.addEventListener("click", saveQuestion);
resetButton.addEventListener("click", resetForm);

async function saveQuestion() {
    hideMessages();
    if (!currentUser) {
        return showError("로그인이 필요합니다.");
    }

    const prompt = promptInput.value.trim();
    if (!prompt) {
        return showError("문제를 입력하세요.");
    }
    if (prompt.length > MAX_PROMPT) {
        return showError(`문제는 ${MAX_PROMPT}자 이내로 입력하세요.`);
    }

    const type = typeSelect.value;
    let choices = null;
    let answerKey = null;

    if (type === "choice") {
        const state = readChoiceState();
        const count = Number(choiceCountSelect.value);
        const filled = state.choices.slice(0, count).map((text) => text.trim());
        if (filled.some((text) => !text)) {
            return showError("보기를 모두 입력하세요.");
        }
        if (state.correctIndex === null) {
            return showError("정답 보기를 선택하세요.");
        }
        if (count < MIN_CHOICES || count > MAX_CHOICES) {
            return showError("보기는 2개에서 5개 사이여야 합니다.");
        }
        choices = filled;
        // 객관식 정답은 보기 번호 문자열("1"~"5")로 저장한다. 채점 코드와 같은 형식이다.
        answerKey = { choice: String(state.correctIndex + 1) };
    } else if (type === "ox") {
        answerKey = { choice: oxAnswer.value };
    } else {
        const answers = shortAnswers.value
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean);
        if (answers.length === 0) {
            return showError("단답 정답을 한 줄 이상 입력하세요.");
        }
        // 첫 줄은 대표 정답, 나머지는 함께 인정할 답이다.
        answerKey = { text: answers[0], accept: answers.slice(1) };
    }

    // 해설은 정답과 같은 문서에 둔다. 문제 문서는 학생 계정도 읽을 수 있어서 거기에 두면 정답이 새기 쉽다.
    const explanation = explanationInput.value.trim();
    if ([...explanation].length > MAX_EXPLANATION) {
        return showError(`해설은 ${MAX_EXPLANATION}자 이내로 입력하세요.`);
    }
    if (explanation) {
        answerKey.explanation = explanation;
    }

    const id = editingId ?? newQuestionId();
    const questionData = {
        ownerEmail: currentUser.email,
        visibility: PRIVATE,
        level: levelSelect.value,
        subject: subjectSelect.value,
        type,
        prompt,
        updatedAt: serverTimestamp()
    };
    if (choices) {
        questionData.choices = choices;
    }
    if (imageData) {
        questionData.image = imageData;
    }
    if (!editingId) {
        questionData.createdAt = serverTimestamp();
    }

    saveButton.disabled = true;
    try {
        // 순서가 중요하다. 정답 규칙은 문제 문서가 먼저 있어야 허용하므로 문제를 먼저 쓴다.
        await setDoc(doc(db, "questions", id), questionData);
        await setDoc(doc(db, "answerKeys", id), answerKey);
        showOk(editingId ? "수정했습니다." : "저장했습니다.");
        resetForm();
        await loadMyQuestions();
    } catch (error) {
        showError(friendlyError(error));
    } finally {
        saveButton.disabled = false;
    }
}

function newQuestionId() {
    // 교사 문제는 "t" 접두사를 붙여 기존 문제(q1, s01 등)와 구분한다.
    return `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

// ---------- 내 문제 목록 ----------

async function loadMyQuestions() {
    listEl.replaceChildren();
    listEmpty.hidden = true;
    myItems = [];
    if (!currentUser) {
        return;
    }

    try {
        const snapshot = await getDocs(query(collection(db, "questions"), where("ownerEmail", "==", currentUser.email)));
        if (snapshot.empty) {
            listEmpty.hidden = false;
            return;
        }
        const items = snapshot.docs
            .map((item) => ({ id: item.id, ...item.data() }))
            .sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0));
        myItems = items;
        [...selectedIds].forEach((id) => {
            if (!items.some((item) => item.id === id)) {
                selectedIds.delete(id);
            }
        });
        items.forEach(renderListItem);
        updateSelectedCount();
    } catch (error) {
        showError(friendlyError(error));
    }
}

function renderListItem(item) {
    const li = document.createElement("li");

    const pick = document.createElement("input");
    pick.type = "checkbox";
    pick.checked = selectedIds.has(item.id);
    pick.setAttribute("aria-label", "내보내기에 포함");
    pick.addEventListener("change", () => {
        if (pick.checked) {
            selectedIds.add(item.id);
        } else {
            selectedIds.delete(item.id);
        }
        updateSelectedCount();
    });

    const label = document.createElement("span");
    label.textContent = `[${typeLabel(item.type)}] ${item.prompt}`;

    const editButton = document.createElement("button");
    editButton.type = "button";
    editButton.textContent = "불러오기";
    editButton.addEventListener("click", () => loadIntoForm(item.id));

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.textContent = "삭제";
    deleteButton.addEventListener("click", () => removeQuestion(item.id, item.prompt));

    li.append(pick, label, editButton, deleteButton);
    listEl.append(li);
}

async function loadIntoForm(id) {
    hideMessages();
    try {
        const [questionSnap, keySnap] = await Promise.all([
            getDoc(doc(db, "questions", id)),
            getDoc(doc(db, "answerKeys", id))
        ]);
        if (!questionSnap.exists()) {
            return showError("문제를 찾을 수 없습니다.");
        }
        const question = questionSnap.data();
        const key = keySnap.exists() ? keySnap.data() : {};

        editingId = id;
        formTitle.textContent = "문제 수정";
        levelSelect.value = question.level ?? "middle";
        subjectSelect.value = question.subject ?? "etc";
        typeSelect.value = question.type;
        promptInput.value = question.prompt;
        explanationInput.value = key.explanation ?? "";
        setImageData(question.image ?? "");
        showPartForType();

        if (question.type === "choice") {
            const choices = question.choices ?? [];
            choiceCountSelect.value = String(choices.length);
            renderChoiceInputs({
                choices,
                correctIndex: Number(key.choice) - 1
            });
        } else if (question.type === "ox") {
            oxAnswer.value = key.choice ?? "O";
        } else {
            shortAnswers.value = [key.text, ...(key.accept ?? [])].filter(Boolean).join("\n");
        }
        window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
        showError(friendlyError(error));
    }
}

async function removeQuestion(id, prompt) {
    hideMessages();
    if (!confirm(`이 문제를 삭제할까요?\n\n${prompt}`)) {
        return;
    }
    try {
        // 정답을 먼저 지운다. 정답 규칙은 문제 문서가 있을 때만 지우기를 허용한다.
        await deleteDoc(doc(db, "answerKeys", id));
        await deleteDoc(doc(db, "questions", id));
        if (editingId === id) {
            resetForm();
        }
        showOk("삭제했습니다.");
        await loadMyQuestions();
    } catch (error) {
        showError(friendlyError(error));
    }
}

// ---------- 파일로 내보내기 ----------

function updateSelectedCount() {
    selectedCount.textContent = `${selectedIds.size}개 선택`;
}

function setAllSelected(on) {
    selectedIds.clear();
    if (on) {
        myItems.forEach((item) => selectedIds.add(item.id));
    }
    listEl.querySelectorAll("input[type=checkbox]").forEach((box) => {
        box.checked = on;
    });
    updateSelectedCount();
}

selectAllButton.addEventListener("click", () => setAllSelected(true));
selectNoneButton.addEventListener("click", () => setAllSelected(false));
exportButton.addEventListener("click", exportQuestions);

function exportMessage(text, ok) {
    exportError.hidden = ok || !text;
    exportOk.hidden = !ok || !text;
    (ok ? exportOk : exportError).textContent = text;
}

async function exportQuestions() {
    exportMessage("", true);
    if (!currentUser) {
        return exportMessage("로그인이 필요합니다.", false);
    }
    const chosen = myItems.filter((item) => selectedIds.has(item.id));
    if (chosen.length === 0) {
        return exportMessage("내보낼 문제를 목록에서 고르세요.", false);
    }

    exportButton.disabled = true;
    try {
        // 정답은 문제와 따로 저장되어 있어 하나씩 읽는다. 내 문제 정답은 내가 읽을 수 있다.
        const keys = await Promise.all(chosen.map((item) => getDoc(doc(db, "answerKeys", item.id))));
        const items = chosen.map((item, index) => ({
            type: item.type,
            prompt: item.prompt,
            choices: item.choices,
            image: item.image ?? "",
            key: keys[index].exists() ? keys[index].data() : {},
            explanation: keys[index].exists() ? (keys[index].data().explanation ?? "") : ""
        }));
        const file = buildQuestionFile({
            title: exportTitle.value,
            settings: { timeLimitSec: Number(exportTime.value), maxPoints: Number(exportPoints.value) },
            items,
            theme: normalizeTheme({ ...deco, title: decoTitle.value })
        });
        // 내려받기 전에 불러올 때와 같은 검사를 먼저 통과시킨다.
        const text = JSON.stringify(file, null, 2);
        const checked = parseQuestionFile(text);
        if (!checked.ok) {
            return exportMessage(checked.errors.join("\n"), false);
        }
        downloadText(text, `${safeFileName(file.title)}.goldenbell.json`);
        exportMessage(`${chosen.length}문항을 파일로 저장했습니다. 호스트 화면에서 불러오세요.`, true);
    } catch (error) {
        exportMessage(friendlyError(error), false);
    } finally {
        exportButton.disabled = false;
    }
}

function safeFileName(title) {
    const cleaned = title.replace(/[\\/:*?"<>|\s]+/g, "_").replace(/^_+|_+$/g, "");
    return cleaned || "문항";
}

function downloadText(text, fileName) {
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}

// ---------- 폼 초기화와 메시지 ----------

function resetForm() {
    editingId = null;
    formTitle.textContent = "새 문제";
    promptInput.value = "";
    explanationInput.value = "";
    setImageData("");
    typeSelect.value = "choice";
    choiceCountSelect.value = "5";
    oxAnswer.value = "O";
    shortAnswers.value = "";
    showPartForType();
    renderChoiceInputs({ choices: [], correctIndex: null });
}

function typeLabel(type) {
    return { choice: "객관식", ox: "OX", short: "단답" }[type] ?? type;
}

function friendlyError(error) {
    if (error?.code === "permission-denied") {
        return "권한이 없습니다. 교사 등록 상태를 확인하세요.";
    }
    return `오류: ${error?.message ?? error}`;
}

function showError(message) {
    formOk.hidden = true;
    formError.hidden = false;
    formError.textContent = message;
}

function showOk(message) {
    formError.hidden = true;
    formOk.hidden = false;
    formOk.textContent = message;
}

function hideMessages() {
    formError.hidden = true;
    formOk.hidden = true;
}
