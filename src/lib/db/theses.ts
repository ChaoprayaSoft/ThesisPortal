import { db } from "../firebase";
import { 
  collection, 
  doc, 
  setDoc, 
  getDocs, 
  getDoc, 
  updateDoc, 
  query, 
  where, 
  orderBy, 
  onSnapshot, 
  deleteField, 
  deleteDoc,
  writeBatch 
} from "firebase/firestore";

export type ThesisStatus = "Preparing" | "Pending Advisor" | "Pending Committee" | "Pending Chairperson" | "Pending Sign. Advisor" | "Pending Sign. Committee" | "Pending Sign. Chairperson" | "Graduate" | "Revise";

export interface ThesisData {
  id?: string;
  title: string;
  abstract: string;
  scope: string;
  year?: string;
  fieldOfStudy?: string;
  groupId: string;
  studentUids: string[]; // student emails or UIDs
  lecturerUids: {
    advisor: string; // email or UID
    committees: string[];
    chairperson: string;
  };
  committeeApprovals?: string[];
  committeeSignApprovals?: string[];
  pendingAbstract?: string;
  pendingScope?: string;
  equipmentCheckStatus?: "Pending Request" | "Requested" | "Approved";
  equipmentChecker?: string; // lecturer UID/email
  status: ThesisStatus;
  currentStage: number; // 0=Adv, 1=Comm, 2=Chair, 3=Sign.Adv, 4=Sign.Comm, 5=Sign.Chair, 6=Graduate
  createdAt: number;
  statusUpdatedAt?: number;
  studentReminderSentAt?: number;
  lastLecturerReminderSentAt?: number;
  deadlines?: {
    advisor?: number | null;
    committee?: number | null;
    chairperson?: number | null;
  };
  graduateComment?: string;
}

export interface ThesisActivity {
  id?: string;
  thesisId: string;
  type: string; // e.g., "Manuscript Submitted", "Reviewed"
  timestamp: number;
  actorEmail: string;
  actorName?: string; // Add optional actorName for backward compatibility
  actorRole: string; // e.g., "Student", "Advisor"
  description: string;
  documentUrl?: string; // Kept for lecturer backwards compatibility
  documentName?: string;
  links?: { type: string, url: string }[]; // Student submitted external links
}

export async function createThesis(thesis: ThesisData) {
  const thesisRef = doc(collection(db, "theses"));
  thesis.id = thesisRef.id;
  thesis.createdAt = Date.now();
  thesis.statusUpdatedAt = Date.now();
  thesis.committeeApprovals = [];
  await setDoc(thesisRef, thesis);
  return thesis;
}

export async function getThesesByStudent(studentIdOrEmail: string) {
  const q = query(collection(db, "theses"), where("studentUids", "array-contains", studentIdOrEmail));
  const snapshot = await getDocs(q);
  return snapshot.docs.map(d => ({ id: d.id, ...d.data() } as ThesisData));
}

export async function getThesesByLecturer(email: string) {
  const snapshot = await getDocs(collection(db, "theses"));
  const allTheses = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as ThesisData));
  return allTheses.filter(t => 
    t.lecturerUids?.advisor === email || 
    t.lecturerUids?.committees?.includes(email) || 
    t.lecturerUids?.chairperson === email ||
    t.equipmentChecker === email
  );
}

export async function getAllTheses() {
  const snapshot = await getDocs(collection(db, "theses"));
  return snapshot.docs.map(d => ({ id: d.id, ...d.data() } as ThesisData));
}

export function subscribeToThesesByStudent(studentIdOrEmail: string, callback: (theses: ThesisData[]) => void) {
  const q = query(collection(db, "theses"), where("studentUids", "array-contains", studentIdOrEmail));
  return onSnapshot(q, (snapshot) => {
    callback(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as ThesisData)));
  });
}

export function subscribeToThesesByLecturer(email: string, callback: (theses: ThesisData[]) => void) {
  return onSnapshot(collection(db, "theses"), (snapshot) => {
    const allTheses = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as ThesisData));
    const filtered = allTheses.filter(t => 
      t.lecturerUids?.advisor === email || 
      t.lecturerUids?.committees?.includes(email) || 
      t.lecturerUids?.chairperson === email ||
      t.equipmentChecker === email
    );
    callback(filtered);
  });
}

export async function deleteThesis(id: string) {
  // 1. Delete all activity logs associated with this thesis using writeBatch
  const activitiesQuery = query(collection(db, "thesisActivities"), where("thesisId", "==", id));
  const activitiesSnapshot = await getDocs(activitiesQuery);
  
  const batch = writeBatch(db);
  activitiesSnapshot.docs.forEach((docSnap) => {
    batch.delete(docSnap.ref);
  });

  // Delete the thesis document in the same batch
  batch.delete(doc(db, "theses", id));
  await batch.commit();

  // 2. Try to clean up legacy storage folders if any exist
  try {
    const { ref, listAll, deleteObject } = await import("firebase/storage");
    const { storage } = await import("../firebase");
    
    const deleteFolder = async (folderPath: string) => {
      const folderRef = ref(storage, folderPath);
      const res = await listAll(folderRef);
      await Promise.all(res.items.map(itemRef => deleteObject(itemRef)));
    };
    
    await Promise.allSettled([
      deleteFolder(`manuscripts/${id}`),
      deleteFolder(`reviews/${id}`)
    ]);
  } catch (err) {
    // Storage cleanup is best-effort and should not block deletion
  }
}

export async function updateThesis(id: string, data: Partial<ThesisData>) {
  await updateDoc(doc(db, "theses", id), {
    ...data,
    statusUpdatedAt: Date.now()
  });
}

export async function updateThesisStatus(thesisId: string, status: ThesisStatus, stage: number) {
  await updateDoc(doc(db, "theses", thesisId), { status, currentStage: stage, statusUpdatedAt: Date.now() });
}

export function getDisplayStatus(t: ThesisData): string {
  if (t.status === "Pending Committee" && t.lecturerUids?.committees?.length > 1) {
    const unapprovedIdx = t.lecturerUids.committees.findIndex(c => !(t.committeeApprovals || []).includes(c));
    if (unapprovedIdx !== -1) {
      return `Pending Committee #${unapprovedIdx + 1}`;
    }
  }
  if (t.status === "Pending Sign. Committee" && t.lecturerUids?.committees?.length > 1) {
    const unapprovedIdx = t.lecturerUids.committees.findIndex(c => !(t.committeeSignApprovals || []).includes(c));
    if (unapprovedIdx !== -1) {
      return `Pending Sign. Committee #${unapprovedIdx + 1}`;
    }
  }
  return t.status;
}

export async function approveThesis(thesisId: string, userEmail: string, role: string, currentThesis: ThesisData) {
  const baseRole = role.startsWith("Committee") ? "Committee" : role;
  let newStatus = currentThesis.status;
  let newStage = currentThesis.currentStage;
  let newCommitteeApprovals = [...(currentThesis.committeeApprovals || [])];
  let newCommitteeSignApprovals = [...(currentThesis.committeeSignApprovals || [])];
  let additionalUpdates: Record<string, any> = {};

  if (baseRole === "Advisor" && currentThesis.status === "Pending Advisor") {
    newStatus = "Preparing";
    newStage = 1;
  } else if (baseRole === "Committee" && currentThesis.status === "Pending Committee") {
    if (!newCommitteeApprovals.includes(userEmail)) {
      newCommitteeApprovals.push(userEmail);
    }
    const allApproved = (currentThesis.lecturerUids?.committees || []).every(email => newCommitteeApprovals.includes(email));
    if (allApproved) {
      newStatus = "Preparing";
      newStage = 2;
    }
  } else if (baseRole === "Chairperson" && currentThesis.status === "Pending Chairperson") {
    newStatus = "Preparing";
    newStage = 3;
    // Set equipment check status atomically in the single update
    additionalUpdates.equipmentCheckStatus = currentThesis.equipmentChecker ? "Pending Request" : "Approved";
  } else if (baseRole === "Advisor" && currentThesis.status === "Pending Sign. Advisor") {
    newStatus = "Preparing";
    newStage = 4;
  } else if (baseRole === "Committee" && currentThesis.status === "Pending Sign. Committee") {
    if (!newCommitteeSignApprovals.includes(userEmail)) {
      newCommitteeSignApprovals.push(userEmail);
    }
    const allApproved = (currentThesis.lecturerUids?.committees || []).every(email => newCommitteeSignApprovals.includes(email));
    if (allApproved) {
      newStatus = "Preparing";
      newStage = 5;
    }
  } else if (baseRole === "Chairperson" && currentThesis.status === "Pending Sign. Chairperson") {
    newStatus = "Graduate";
    newStage = 6;
  } else {
    throw new Error("Invalid approval step.");
  }

  await updateDoc(doc(db, "theses", thesisId), {
    status: newStatus,
    currentStage: newStage,
    committeeApprovals: newCommitteeApprovals,
    committeeSignApprovals: newCommitteeSignApprovals,
    statusUpdatedAt: Date.now(),
    ...additionalUpdates
  });
}

export function getStatusForStage(stage: number): ThesisStatus {
  switch (stage) {
    case 0: return "Pending Advisor";
    case 1: return "Pending Committee";
    case 2: return "Pending Chairperson";
    case 3: return "Pending Sign. Advisor";
    case 4: return "Pending Sign. Committee";
    case 5: return "Pending Sign. Chairperson";
    case 6: return "Graduate";
    default: return "Pending Advisor";
  }
}

export async function rejectThesis(thesisId: string) {
  await updateDoc(doc(db, "theses", thesisId), {
    status: "Revise",
    statusUpdatedAt: Date.now()
  });
}

export async function logThesisActivity(activity: Omit<ThesisActivity, "id">) {
  const actRef = doc(collection(db, "thesisActivities"));
  const fullActivity = { ...activity, id: actRef.id };
  await setDoc(actRef, fullActivity);
  return fullActivity;
}

export async function getThesisActivities(thesisId: string) {
  const q = query(collection(db, "thesisActivities"), where("thesisId", "==", thesisId));
  const snapshot = await getDocs(q);
  // Sort descending by timestamp (newest first)
  const activities = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as ThesisActivity));
  return activities.sort((a, b) => b.timestamp - a.timestamp);
}

export function subscribeToThesisActivities(thesisId: string, callback: (activities: ThesisActivity[]) => void) {
  const q = query(collection(db, "thesisActivities"), where("thesisId", "==", thesisId));
  return onSnapshot(q, (snapshot) => {
    const activities = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as ThesisActivity));
    callback(activities.sort((a, b) => b.timestamp - a.timestamp));
  });
}

export async function approveTopicEdits(thesisId: string, newAbstract: string, newScope: string) {
  await updateDoc(doc(db, "theses", thesisId), {
    abstract: newAbstract,
    scope: newScope,
    pendingAbstract: deleteField(),
    pendingScope: deleteField(),
    statusUpdatedAt: Date.now()
  });
}

export async function rejectTopicEdits(thesisId: string) {
  await updateDoc(doc(db, "theses", thesisId), {
    pendingAbstract: deleteField(),
    pendingScope: deleteField(),
    statusUpdatedAt: Date.now()
  });
}

export async function deleteThesisActivity(activityId: string) {
  await deleteDoc(doc(db, "thesisActivities", activityId));
}

export async function requestEquipmentCheck(thesisId: string) {
  await updateDoc(doc(db, "theses", thesisId), {
    equipmentCheckStatus: "Requested",
    statusUpdatedAt: Date.now()
  });
}

export async function approveEquipmentCheck(thesisId: string) {
  await updateDoc(doc(db, "theses", thesisId), {
    equipmentCheckStatus: "Approved",
    statusUpdatedAt: Date.now()
  });
}

export async function rejectEquipmentCheck(thesisId: string) {
  await updateDoc(doc(db, "theses", thesisId), {
    equipmentCheckStatus: "Pending Request",
    statusUpdatedAt: Date.now()
  });
}
