import { db } from '../firebase';
import { 
  doc, 
  getDoc, 
  setDoc, 
  updateDoc, 
  collection, 
  getDocs, 
  serverTimestamp, 
  runTransaction 
} from 'firebase/firestore';
import { MemberProfile, FrequentLocation, UserProfile } from '../types';

export function formatMemberCode(num: number): string {
  return `ATC-Member #${String(num).padStart(3, '0')}`;
}

export function parseMemberNumber(code?: string): number | null {
  if (!code) return null;
  const match = code.match(/ATC-Member\s*#?(\d+)/i);
  if (match && match[1]) {
    return parseInt(match[1], 10);
  }
  return null;
}

/**
 * Gets the next sequential member number.
 * First applicant gets 1 (ATC-Member #001), next gets 2 (ATC-Member #002), etc.
 */
export async function getNextSequentialMemberNumber(): Promise<number> {
  const localHighestStr = localStorage.getItem('atc_member_highest_number');
  let localHighest = localHighestStr ? parseInt(localHighestStr, 10) : 0;

  try {
    const counterRef = doc(db, 'memberCounters', 'global');
    const snap = await getDoc(counterRef);
    if (snap.exists()) {
      const data = snap.data();
      const dbCount = typeof data.currentCount === 'number' ? data.currentCount : 0;
      const highest = Math.max(dbCount, localHighest);
      return highest + 1;
    }

    // If counter doc doesn't exist yet, check how many docs in members collection
    try {
      const membersSnap = await getDocs(collection(db, 'members'));
      const existingMembersCount = membersSnap.size;
      const highest = Math.max(existingMembersCount, localHighest);
      return highest + 1;
    } catch {
      // If collection query fails, fallback to localHighest + 1
      return Math.max(localHighest, 0) + 1;
    }
  } catch (err) {
    console.warn("Could not query Firestore for member count, using local counter:", err);
    return Math.max(localHighest, 0) + 1;
  }
}

/**
 * Registers a new membership for a logged-in user with a sequential number.
 */
export async function applyForMembership({
  uid,
  email,
  fullName,
  phoneNumber,
  employeeId,
  department,
  initialFrequentLocations
}: {
  uid: string;
  email: string;
  fullName: string;
  phoneNumber: string;
  employeeId: string;
  department: string;
  initialFrequentLocations?: FrequentLocation[];
}): Promise<MemberProfile> {
  // Check if member profile already exists in localStorage or Firestore
  const cached = localStorage.getItem(`atc_member_${uid}`);
  if (cached) {
    try {
      const parsed: MemberProfile = JSON.parse(cached);
      if (parsed.memberCode && parsed.memberCode.startsWith('ATC-Member')) {
        return parsed;
      }
    } catch (e) {
      console.warn("Error reading cached member", e);
    }
  }

  // Obtain next sequential number
  let nextNumber = 1;
  try {
    nextNumber = await getNextSequentialMemberNumber();
  } catch (e) {
    const localHighest = parseInt(localStorage.getItem('atc_member_highest_number') || '0', 10);
    nextNumber = localHighest + 1;
  }

  const memberCode = formatMemberCode(nextNumber);

  const defaultLocations: FrequentLocation[] = initialFrequentLocations && initialFrequentLocations.length > 0
    ? initialFrequentLocations
    : [
        {
          id: `loc-${Date.now()}-1`,
          label: 'จุดประจำ 1: ฐาน HIB Base',
          pickupPoint: 'หน้า ม.อ. (PSU Gate)',
          destination: 'SLB HIB base',
          tripScope: 'in_city',
          notes: 'เดินทางไปปฏิบัติงาน'
        }
      ];

  const newProfile: MemberProfile = {
    uid,
    memberCode,
    fullName,
    phoneNumber,
    email,
    employeeId,
    department: department || 'Operations',
    frequentLocations: defaultLocations,
    createdAt: new Date().toISOString()
  };

  // 1. Cache immediately in localStorage
  localStorage.setItem(`atc_member_${uid}`, JSON.stringify(newProfile));
  localStorage.setItem('atc_member_highest_number', String(nextNumber));

  // 2. Persist to Firestore
  try {
    // Write to members collection
    await setDoc(doc(db, 'members', uid), {
      ...newProfile,
      memberNumber: nextNumber,
      isMember: true,
      updatedAt: serverTimestamp(),
      createdAt: serverTimestamp()
    }, { merge: true });

    // Update global counter
    await setDoc(doc(db, 'memberCounters', 'global'), {
      currentCount: nextNumber,
      lastAssignedCode: memberCode,
      lastUpdated: serverTimestamp()
    }, { merge: true });

    // Update userProfiles
    await updateDoc(doc(db, 'userProfiles', uid), {
      memberCode,
      memberNumber: nextNumber,
      isMember: true,
      employeeId,
      department: department || 'Operations',
      phoneNumber,
      frequentLocations: defaultLocations
    }).catch(err => {
      // If doc update failed (e.g., fields missing in rules), try setDoc merge
      return setDoc(doc(db, 'userProfiles', uid), {
        uid,
        email,
        name: fullName,
        role: 'user',
        memberCode,
        memberNumber: nextNumber,
        isMember: true,
        employeeId,
        department: department || 'Operations',
        phoneNumber,
        frequentLocations: defaultLocations
      }, { merge: true });
    });
  } catch (err) {
    console.warn("Firestore member save completed with warnings (cached locally):", err);
  }

  return newProfile;
}

/**
 * Checks if user is an approved/active ATC member
 */
export function isUserActiveMember(user: any, userProfile: UserProfile | null): boolean {
  if (!user) return false;
  if (userProfile?.memberCode && userProfile.memberCode.startsWith('ATC-Member')) {
    return true;
  }
  if ((userProfile as any)?.isMember) {
    return true;
  }
  const cached = localStorage.getItem(`atc_member_${user.uid}`);
  if (cached) {
    try {
      const parsed = JSON.parse(cached);
      if (parsed.memberCode && parsed.memberCode.startsWith('ATC-Member')) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}
