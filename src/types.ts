export type UserRole = 'user' | 'owner' | 'admin';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected';
export type QueueStatus = 'waiting' | 'next' | 'serving' | 'completed' | 'cancelled';

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  phoneNumber?: string;
  fcmToken?: string;
  role: UserRole;
  status: 'active' | 'pending';
  createdAt: string;
  notificationPreferences?: {
    push: boolean;
    email: boolean;
    sms: boolean;
  };
}

export interface Organisation {
  id: string;
  ownerId: string;
  name: string;
  type: 'Hospital' | 'Bank' | 'Shop' | 'Service Center';
  description: string;
  address: string;
  city: string;
  state: string;
  location?: {
    lat: number;
    lng: number;
  };
  approvalStatus: ApprovalStatus;
  createdAt: string;
}

export interface Queue {
  organisationId: string;
  currentToken: number;
  lastToken: number;
  updatedAt: string;
}

export interface QueueUser {
  id: string;
  userId: string;
  organisationId: string;
  token: number;
  status: QueueStatus;
  joinedAt: string;
}

export interface Service {
  id: string;
  organisationId: string;
  serviceName: string;
  providerName: string;
  details: string;
  timing: string;
}

export interface KYCDetails {
  ownerId: string;
  pan: string;
  gst?: string;
  idProofUrl?: string;
  bankDetails: {
    accountHolder: string;
    bankName: string;
    accountNumber: string;
    ifsc: string;
  };
}
