// Simple in-memory store for demonstration purposes
export const mockDb: Record<string, any> = {
  users: {
    "1234567890": {
      status: "free",
      key: undefined,
      duration: undefined,
      expiresAt: null,
      linkedAt: null,
    },
  },
  keys: {
    "PERC-DEMO-XXXX-XXXX": {
      valid: true,
      used: false,
      duration: "30d",
    },
    "PERC-LIFE-TIME-DEMO": {
      valid: true,
      used: false,
      duration: "lifetime",
    },
  },
};
