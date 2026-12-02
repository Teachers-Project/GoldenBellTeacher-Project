import { collection, doc, getDoc, getDocs } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

export async function loadStoredGameSet(db) {
    const snapshot = await getDoc(doc(db, "gameSets", "picnic-2026"));
    return snapshot.exists() ? snapshot.data() : null;
}

export async function loadStoredQuestions(db) {
    const snapshot = await getDocs(collection(db, "questions"));
    if (snapshot.empty) {
        return null;
    }
    return snapshot.docs.map((item) => item.data());
}

export async function loadStoredMissions(db) {
    const snapshot = await getDocs(collection(db, "missions"));
    if (snapshot.empty) {
        return null;
    }
    return snapshot.docs.map((item) => item.data());
}

// 교사 허용 목록에 있는지 확인한다. 규칙이 교사에게만 읽기를 허락하므로,
// 읽기에 성공하면 교사이고 permission-denied면 교사가 아니다.
export async function checkTeacher(db, email) {
    try {
        await getDoc(doc(db, "teachers", String(email || "").toLowerCase()));
        return true;
    } catch (error) {
        if (error.code === "permission-denied") {
            return false;
        }
        throw error;
    }
}

// 교사 확인. 교사 인증을 방금 마쳤다면 로그인 토큰에 아직 반영되지 않았을 수 있어서,
// 처음 실패하면 토큰을 새로 받아 한 번 더 확인한다.
export async function checkTeacherFresh(db, user) {
    if (await checkTeacher(db, user.email)) {
        return true;
    }
    await user.getIdToken(true);
    return checkTeacher(db, user.email);
}

// 이번 판에 나오는 문제의 정답만 읽는다. 정답 전체를 읽으면 문제 수만큼 읽기 횟수가 든다.
export async function loadAnswersFor(db, questionIds, cache = {}) {
    const missing = [...new Set(questionIds)].filter((id) => id && !(id in cache));
    const snapshots = await Promise.all(missing.map((id) => getDoc(doc(db, "answerKeys", id))));
    snapshots.forEach((snapshot, index) => {
        cache[missing[index]] = snapshot.exists() ? snapshot.data() : null;
    });
    return cache;
}
