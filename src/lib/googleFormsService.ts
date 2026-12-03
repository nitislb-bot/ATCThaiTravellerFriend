import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, User } from 'firebase/auth';
import { auth } from '../firebase';

export const GOOGLE_FORMS_SCOPES = [
  'https://www.googleapis.com/auth/forms.body',
  'https://www.googleapis.com/auth/forms.responses.readonly',
];

let cachedAccessToken: string | null = null;
let isSigningIn = false;

export const setCachedFormsAccessToken = (token: string | null) => {
  cachedAccessToken = token;
};

export const getCachedFormsAccessToken = (): string | null => {
  return cachedAccessToken;
};

export const initGoogleFormsAuth = (
  onTokenAvailable?: (user: User, token: string) => void,
  onTokenMissing?: () => void
) => {
  return onAuthStateChanged(auth, (user) => {
    if (user && cachedAccessToken) {
      onTokenAvailable?.(user, cachedAccessToken);
    } else {
      if (!isSigningIn) {
        cachedAccessToken = null;
      }
      onTokenMissing?.();
    }
  });
};

export const googleSignInForForms = async (): Promise<{
  user: User;
  accessToken: string;
}> => {
  const provider = new GoogleAuthProvider();
  for (const scope of GOOGLE_FORMS_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({ prompt: 'consent' });

  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('ไม่ได้รับสิทธิ์การเข้าถึง Google Forms กรุณากดอนุญาตสิทธิ์เมื่อลงชื่อเข้าใช้');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: credential.accessToken };
  } finally {
    isSigningIn = false;
  }
};

export interface CreatedGoogleFormResult {
  formId: string;
  title: string;
  responderUri: string;
  editUrl: string;
  questionCount: number;
}

export interface GoogleFormResponseEntry {
  responseId: string;
  submittedAt: string;
  respondentEmail?: string;
  answers: Array<{
    questionTitle: string;
    value: string;
  }>;
}

const PASSENGER_FORM_ITEMS = [
  {
    title: '01. ข้อมูลผู้โดยสารตามเอกสารเดินทาง (As on Passport / ID)',
    description:
      'กรุณากรอกชื่อภาษาอังกฤษให้ตรงกับหนังสือเดินทางหรือบัตรประชาชนเพื่อความถูกต้องในการออกตั๋วและประกันภัยผู้โดยสาร',
    pageBreakItem: {},
  },
  {
    title: 'คำนำหน้า (Title)',
    questionItem: {
      question: {
        required: true,
        choiceQuestion: {
          type: 'RADIO',
          options: [
            { value: 'Mr.' },
            { value: 'Mrs.' },
            { value: 'Ms.' },
            { value: 'Dr.' },
          ],
        },
      },
    },
  },
  {
    title: 'ชื่อจริงภาษาอังกฤษ (First / Given Name — As on Passport)',
    description: 'ตัวอย่าง: SOMCHAI',
    questionItem: {
      question: {
        required: true,
        textQuestion: { paragraph: false },
      },
    },
  },
  {
    title: 'ชื่อกลางภาษาอังกฤษ (Middle Name — ถ้ามี)',
    questionItem: {
      question: {
        required: false,
        textQuestion: { paragraph: false },
      },
    },
  },
  {
    title: 'นามสกุลภาษาอังกฤษ (Last / Surname — As on Passport)',
    description: 'ตัวอย่าง: JAIDEE',
    questionItem: {
      question: {
        required: true,
        textQuestion: { paragraph: false },
      },
    },
  },
  {
    title: 'ชื่อ-นามสกุล ภาษาไทย (สำหรับป้ายรับ/ตั๋วในประเทศ)',
    description: 'ตัวอย่าง: นายสมชาย ใจดี',
    questionItem: {
      question: {
        required: true,
        textQuestion: { paragraph: false },
      },
    },
  },
  {
    title: 'วันเดือนปีเกิด (Date of Birth)',
    questionItem: {
      question: {
        required: true,
        dateQuestion: { includeTime: false, includeYear: true },
      },
    },
  },
  {
    title: 'เพศ (Gender)',
    questionItem: {
      question: {
        required: false,
        choiceQuestion: {
          type: 'RADIO',
          options: [
            { value: 'ชาย (Male)' },
            { value: 'หญิง (Female)' },
            { value: 'ไม่ระบุ (Prefer not to say)' },
          ],
        },
      },
    },
  },
  {
    title: 'สัญชาติ (Nationality)',
    description: 'ตัวอย่าง: Thai / American / Japanese',
    questionItem: {
      question: {
        required: true,
        textQuestion: { paragraph: false },
      },
    },
  },
  {
    title: '02. ข้อมูลเอกสารยืนยันตัวตน (Passport / National ID)',
    description: 'ใช้สำหรับการตรวจสอบตัวตนผู้โดยสารและคุ้มครองประกันภัยระหว่างเดินทาง',
    pageBreakItem: {},
  },
  {
    title: 'ประเภทเอกสาร (Document Type)',
    questionItem: {
      question: {
        required: true,
        choiceQuestion: {
          type: 'RADIO',
          options: [
            { value: 'หนังสือเดินทาง (Passport)' },
            { value: 'บัตรประชาชน (National ID)' },
          ],
        },
      },
    },
  },
  {
    title: 'หมายเลขหนังสือเดินทาง หรือ เลขบัตรประจำตัวประชาชน (Passport / ID Number)',
    questionItem: {
      question: {
        required: true,
        textQuestion: { paragraph: false },
      },
    },
  },
  {
    title: 'ประเทศผู้ออกเอกสาร (Issuing Country)',
    description: 'ตัวอย่าง: Thailand',
    questionItem: {
      question: {
        required: true,
        textQuestion: { paragraph: false },
      },
    },
  },
  {
    title: 'วันหมดอายุเอกสาร (Document Expiry Date)',
    questionItem: {
      question: {
        required: true,
        dateQuestion: { includeTime: false, includeYear: true },
      },
    },
  },
  {
    title: '03. ข้อมูลติดต่อและผู้ติดต่อกรณีฉุกเฉิน (Contact & Emergency Details)',
    pageBreakItem: {},
  },
  {
    title: 'เบอร์โทรศัพท์มือถือ (Mobile Phone)',
    description: 'ตัวอย่าง: 081-234-5678 หรือ +66...',
    questionItem: {
      question: {
        required: true,
        textQuestion: { paragraph: false },
      },
    },
  },
  {
    title: 'อีเมลติดต่อ (Email Address)',
    questionItem: {
      question: {
        required: true,
        textQuestion: { paragraph: false },
      },
    },
  },
  {
    title: 'LINE ID หรือ WhatsApp (ถ้ามี)',
    questionItem: {
      question: {
        required: false,
        textQuestion: { paragraph: false },
      },
    },
  },
  {
    title: 'ชื่อผู้ติดต่อฉุกเฉิน และความสัมพันธ์ (Emergency Contact Name & Relationship)',
    description: 'ตัวอย่าง: นางสมหญิง ใจดี (คู่สมรส / Spouse)',
    questionItem: {
      question: {
        required: true,
        textQuestion: { paragraph: false },
      },
    },
  },
  {
    title: 'เบอร์โทรผู้ติดต่อฉุกเฉิน (Emergency Contact Phone)',
    questionItem: {
      question: {
        required: true,
        textQuestion: { paragraph: false },
      },
    },
  },
  {
    title: '04. บริการรถรับ-ส่งที่ต้องการและคำขอพิเศษ (Service & Special Assistance)',
    pageBreakItem: {},
  },
  {
    title: 'ระดับรถที่ต้องการใช้งานประจำ (Preferred Vehicle Class)',
    questionItem: {
      question: {
        required: true,
        choiceQuestion: {
          type: 'RADIO',
          options: [
            { value: 'Executive Sedan (1–3 ท่าน)' },
            { value: 'VIP Cabin Van (4–10 ท่าน)' },
            { value: 'Multi-Drop Charter (11–32 ท่าน)' },
          ],
        },
      },
    },
  },
  {
    title: 'สนามบิน / ศูนย์รับ-ส่งที่ใช้บ่อย (Frequent Airport / Hub)',
    questionItem: {
      question: {
        required: false,
        choiceQuestion: {
          type: 'DROP_DOWN',
          options: [
            { value: 'HDY · ท่าอากาศยานหาดใหญ่ (Hat Yai International)' },
            { value: 'BKK · ท่าอากาศยานสุวรรณภูมิ (Suvarnabhumi)' },
            { value: 'DMK · ท่าอากาศยานดอนเมือง (Don Mueang)' },
            { value: 'HKT · ท่าอากาศยานภูเก็ต (Phuket International)' },
            { value: 'CNX · ท่าอากาศยานเชียงใหม่ (Chiang Mai International)' },
            { value: 'KBV · ท่าอากาศยานกระบี่ (Krabi International)' },
            { value: 'Corporate / City Pickup Only' },
          ],
        },
      },
    },
  },
  {
    title: 'บริษัท / หน่วยงาน / รหัสพนักงาน (Organization / Account — ถ้ามี)',
    questionItem: {
      question: {
        required: false,
        textQuestion: { paragraph: false },
      },
    },
  },
  {
    title: 'ความช่วยเหลือและอุปกรณ์พิเศษ (Special Assistance)',
    questionItem: {
      question: {
        required: false,
        choiceQuestion: {
          type: 'CHECKBOX',
          options: [
            { value: 'ต้องการคาร์ซีทสำหรับเด็ก (Child Safety Seat)' },
            { value: 'บริการผู้โดยสารวีลแชร์ (Wheelchair Assistance)' },
            { value: 'สัมภาระขนาดใหญ่ / ถุงกอล์ฟ (Oversized / Golf Bag)' },
            { value: 'บริการถือป้ายต้อนรับสนามบิน (VIP Airport Meet & Greet)' },
            { value: 'ต้องการใบเสร็จรับเงิน / ใบกำกับภาษีบริษัท' },
          ],
        },
      },
    },
  },
  {
    title: 'หมายเหตุเพิ่มเติม / ข้อมูลเที่ยวบิน / จุดนัดพบ (Travel Preferences)',
    questionItem: {
      question: {
        required: false,
        textQuestion: { paragraph: true },
      },
    },
  },
  {
    title: 'การยืนยันความถูกต้องของข้อมูล (Declaration & Consent)',
    questionItem: {
      question: {
        required: true,
        choiceQuestion: {
          type: 'CHECKBOX',
          options: [
            {
              value:
                'ข้าพเจ้ายืนยันว่าข้อมูลส่วนบุคคลและเอกสารเดินทางข้างต้นเป็นความจริง และยินยอมให้ ATC Transportation ใช้ข้อมูลเพื่อการยืนยันตัวตน ประกันภัย และประสานงานรับ-ส่ง',
            },
          ],
        },
      },
    },
  },
];

async function parseGoogleApiError(res: Response): Promise<string> {
  try {
    const data = await res.json();
    if (data?.error?.message) {
      return data.error.message;
    }
  } catch {
    // fallback below
  }
  return `Google Forms API error (${res.status})`;
}

export async function createInternationalPassengerGoogleForm(
  accessToken: string,
  customTitle?: string
): Promise<CreatedGoogleFormResult> {
  const formTitle =
    customTitle?.trim() ||
    'ATC Transportation — ลงทะเบียนผู้โดยสารระหว่างประเทศ (Passenger Registration)';

  // 1. Create the Google Form
  const createRes = await fetch('https://forms.googleapis.com/v1/forms', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      info: {
        title: formTitle,
        documentTitle: formTitle,
      },
    }),
  });

  if (!createRes.ok) {
    throw new Error(await parseGoogleApiError(createRes));
  }

  const createdForm = await createRes.json();
  const formId: string = createdForm.formId;
  const safeFormId = encodeURIComponent(formId.trim());

  // 2. Populate description and all International Passenger Registration sections/questions
  const requests = [
    {
      updateFormInfo: {
        info: {
          description:
            'แบบฟอร์มลงทะเบียนข้อมูลส่วนบุคคลสำหรับผู้โดยสาร ATC Transportation (มาตรฐานการบินระหว่างประเทศ) เพื่อใช้ในการสมัครใช้งานระบบ ยืนยันตัวตน ประสานงานรับ-ส่งสนามบิน และความคุ้มครองประกันภัยผู้โดยสารตลอดการเดินทาง',
        },
        updateMask: 'description',
      },
    },
    ...PASSENGER_FORM_ITEMS.map((item, index) => ({
      createItem: {
        item,
        location: { index },
      },
    })),
  ];

  const batchRes = await fetch(
    `https://forms.googleapis.com/v1/forms/${safeFormId}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        includeFormInResponse: true,
        requests,
      }),
    }
  );

  if (!batchRes.ok) {
    throw new Error(await parseGoogleApiError(batchRes));
  }

  const batchData = await batchRes.json();
  const finalForm = batchData.form || createdForm;

  return {
    formId,
    title: finalForm.info?.title || formTitle,
    responderUri:
      finalForm.responderUri || `https://docs.google.com/forms/d/${safeFormId}/viewform`,
    editUrl: `https://docs.google.com/forms/d/${safeFormId}/edit`,
    questionCount: PASSENGER_FORM_ITEMS.filter((i) => 'questionItem' in i).length,
  };
}

export function extractGoogleFormId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/forms\/d\/(?:e\/)?([a-zA-Z0-9_-]+)/);
  if (match && match[1]) {
    return match[1];
  }
  return trimmed;
}

export async function fetchGoogleFormResponses(
  accessToken: string,
  formIdOrUrl: string
): Promise<{
  formTitle: string;
  responderUri: string;
  editUrl: string;
  responses: GoogleFormResponseEntry[];
}> {
  const formId = extractGoogleFormId(formIdOrUrl);
  const safeFormId = encodeURIComponent(formId);

  const [formRes, responsesRes] = await Promise.all([
    fetch(`https://forms.googleapis.com/v1/forms/${safeFormId}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    }),
    fetch(`https://forms.googleapis.com/v1/forms/${safeFormId}/responses`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    }),
  ]);

  if (!formRes.ok) {
    throw new Error(await parseGoogleApiError(formRes));
  }
  if (!responsesRes.ok) {
    throw new Error(await parseGoogleApiError(responsesRes));
  }

  const formJson = await formRes.json();
  const responsesJson = await responsesRes.json();

  const questionTitleMap = new Map<string, string>();
  for (const item of formJson.items || []) {
    const qId = item?.questionItem?.question?.questionId;
    if (qId && item?.title) {
      questionTitleMap.set(qId, item.title);
    }
  }

  const mappedResponses: GoogleFormResponseEntry[] = (responsesJson.responses || []).map(
    (resp: any) => {
      const answersObj = resp.answers || {};
      const parsedAnswers = Object.entries(answersObj).map(([qId, ans]: [string, any]) => {
        const textVals: string[] = (ans?.textAnswers?.answers || []).map((a: any) =>
          String(a?.value ?? '')
        );
        return {
          questionTitle: questionTitleMap.get(qId) || qId,
          value: textVals.join(', '),
        };
      });

      return {
        responseId: resp.responseId,
        submittedAt: resp.lastSubmittedTime || resp.createTime || '',
        respondentEmail: resp.respondentEmail,
        answers: parsedAnswers,
      };
    }
  );

  return {
    formTitle: formJson.info?.title || 'Google Form',
    responderUri:
      formJson.responderUri || `https://docs.google.com/forms/d/${safeFormId}/viewform`,
    editUrl: `https://docs.google.com/forms/d/${safeFormId}/edit`,
    responses: mappedResponses,
  };
}
