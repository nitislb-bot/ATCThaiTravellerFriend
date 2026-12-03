export type Destination = string;
export type VehicleType = string;
export type RegistrationStatus = 'pending' | 'verified' | 'acknowledged' | 'assigned' | 'en_route' | 'completed' | 'cancelled' | 'rejected' | 'driver_rejected';

export type TripPlanStatus =
  | 'none'
  | 'driver_recommended'
  | 'pending_customer_approval'
  | 'customer_approved'
  | 'customer_revision_requested'
  | 'admin_approved'
  | 'admin_revision_requested';

export interface TripPlanRestStop {
  name: string;
  address?: string;
  placeId?: string;
  lat?: number;
  lng?: number;
  distanceKm?: number;
  travelMinutes?: number;
  durationMinutes?: number;
  note?: string;
}

export type TripScheduleItemType = 'standby' | 'pickup' | 'rest_stop' | 'waypoint' | 'destination' | 'extra';

export interface TripScheduleItem {
  id: string;
  type: TripScheduleItemType;
  time: string;
  title: string;
  location?: string;
  distanceKm?: number;
  travelMinutes?: number;
  stopDurationMinutes?: number;
  note?: string;
}

export interface TripScheduleDay {
  dayNumber: number;
  date?: string;
  title: string;
  standbyLeadMinutes?: number;
  items: TripScheduleItem[];
}

export interface DropPoint {
  name: string;
  address?: string;
  placeId?: string;
  lat?: number;
  lng?: number;
}

export interface Registration {
  id?: string;
  uid: string;
  fullName: string;
  phoneNumber: string;
  destination: Destination;
  travelDate: string;
  tripScope?: 'in_city' | 'outside_city';
  location?: {
    latitude: number;
    longitude: number;
  };
  pickupPoint: string;
  pickupTime?: string;
  vehicleAssigned?: string;
  driverName?: string;
  driverPhone?: string;
  driverId?: string;
  delayMessage?: string;
  pickedUpAt?: any;
  completedAt?: any;
  status: RegistrationStatus;
  createdAt: any;
  priority?: number;
  priorityLevel?: 'high' | 'medium' | 'low';
  priorityRemark?: string;
  // Passenger & baggage capacity info for Admin vehicle selection
  passengerCount?: number;
  baggageCount?: number;
  // On-demand / Call Driver & Driver Accept/Reject flow
  bookingType?: 'scheduled' | 'on_demand';
  isCallDriver?: boolean;
  driverResponseStatus?: 'pending' | 'accepted' | 'rejected';
  rejectionReason?: string;
  rejectedAt?: any;
  acceptedAt?: any;
  etaMinutes?: number;
  etaString?: string;
  passengerLocationNotes?: string;
  // Google Maps custom route details
  pickupAddress?: string;
  pickupPlaceId?: string;
  destinationAddress?: string;
  destinationPlaceId?: string;
  destinationLocation?: {
    latitude: number;
    longitude: number;
  };
  additionalDropPoints?: DropPoint[];
  // Driver -> Admin -> Customer Trip Plan & Route Recommendation workflow
  planStatus?: TripPlanStatus;
  planRecommendedRoute?: string;
  planRecommendedTime?: string;
  planRestStops?: TripPlanRestStop[];
  planScheduleDays?: TripScheduleDay[];
  planDriverNotes?: string;
  planEstimatedDistanceText?: string;
  planEstimatedDurationText?: string;
  planSubmittedBy?: string;
  planSubmittedAt?: any;
  planAdminNotes?: string;
  planSentToCustomerBy?: string;
  planSentToCustomerAt?: any;
  planCustomerNote?: string;
  planCustomerActionAt?: any;
  planDriverAcknowledged?: boolean;
  planDriverAcknowledgedAt?: any;
  planDriverAcknowledgedBy?: string;
  // Transportation cost negotiation & direct chat metadata
  estimatedCost?: number;
  costNotes?: string;
  costStatus?: 'unquoted' | 'quoted' | 'negotiating' | 'confirmed';
  costQuotedBy?: string;
  costQuotedAt?: any;
  costConfirmedByUser?: boolean;
  costConfirmedAt?: any;
  // Admin ticket ownership & task completion attribution
  assignedAdminUid?: string | null;
  assignedAdminName?: string | null;
  assignedAdminEmail?: string | null;
  assignedAdminAt?: any;
  assignedAdminBy?: string | null;
  completedByAdminName?: string | null;
  completedByAdminEmail?: string | null;
  lastChatMessage?: string;
  lastChatAt?: any;
  updatedAt?: any;
}

export interface TripMessage {
  id?: string;
  registrationId: string;
  registrationUid: string;
  senderUid: string;
  senderName: string;
  senderEmail?: string;
  senderRole: 'user' | 'admin';
  text: string;
  messageType: 'text' | 'cost_quote' | 'cost_confirm' | 'edit_notice' | 'plan_proposal' | 'plan_approval';
  quotedCost?: number;
  attachmentDataUrl?: string;
  attachmentName?: string;
  createdAt: any;
}

export interface FrequentLocation {
  id: string;
  label: string;
  pickupPoint: string;
  destination: string;
  tripScope?: 'in_city' | 'outside_city';
  notes?: string;
}

export interface MemberProfile {
  id?: string;
  uid: string;
  memberCode: string;
  fullName: string;
  phoneNumber: string;
  email?: string;
  department?: string;
  employeeId?: string;
  frequentLocations?: FrequentLocation[];
  createdAt?: any;
  updatedAt?: any;
}

export type AdminLevel = 'master' | 'logistic';

export interface AdminDirectoryEntry {
  email: string;
  name: string;
  adminLevel: AdminLevel;
  status: 'active' | 'revoked' | 'removed';
  position?: string;
  notes?: string;
  uid?: string | null;
  source?: 'legacy_super_admin' | 'user_profile' | 'ticket_history' | 'manual';
  addedBy?: string | null;
  updatedBy?: string | null;
  createdAt?: any;
  updatedAt?: any;
}

export interface UserProfile {
  uid: string;
  email: string;
  name?: string;
  role: 'admin' | 'user' | 'driver';
  adminLevel?: AdminLevel;
  driverId?: string;
  assignedDestination?: string;
  assignedDestinations?: string[];
  assignedVehicleId?: string;
  approvalStatus?: 'pending' | 'approved' | 'rejected';
  approvedAt?: any;
  expiryDate?: any;
  joiningDate?: any;
  deactivationReason?: string;
  isInvited?: boolean;
  phoneNumber?: string;
  priority?: number;
  priorityLevel?: 'high' | 'medium' | 'low';
  priorityRemark?: string;
  position?: string;
  lastActive?: any;
  // Admin-designated passenger permission for custom Google Maps pickup/destination booking
  allowCustomBooking?: boolean;
  // Membership & frequent routes
  memberCode?: string;
  employeeId?: string;
  department?: string;
  frequentLocations?: FrequentLocation[];
}

export interface SystemLog {
  id?: string;
  uid: string;
  userEmail: string;
  userName: string;
  action: string;
  path?: string;
  details?: string;
  timestamp: any;
}

export interface PassengerProfile {
  id?: string;
  uid: string;
  email: string;
  title: 'Mr.' | 'Mrs.' | 'Ms.' | 'Dr.';
  firstNameEn: string;
  middleNameEn?: string;
  lastNameEn: string;
  thaiFullName: string;
  dateOfBirth: string;
  gender: 'Male' | 'Female' | 'Prefer not to say';
  nationality: string;
  documentType: 'Passport' | 'National ID';
  documentNumber: string;
  issuingCountry: string;
  documentExpiryDate: string;
  phoneNumber: string;
  alternateContact?: string;
  emergencyContactName: string;
  emergencyContactRelation: string;
  emergencyContactPhone: string;
  preferredVehicleClass: 'Executive Sedan' | 'VIP Cabin Van' | 'Multi-Drop Charter';
  frequentAirport?: string;
  organizationName?: string;
  specialAssistance?: string[];
  travelNotes?: string;
  memberCode?: string;
  consentAccepted: boolean;
  createdAt?: any;
  updatedAt?: any;
}

export interface DriverApplication {
  id?: string;
  uid: string;
  email: string;
  driverName: string;
  experience: string;
  phoneNumber: string;
  vehiclePlate: string;
  vehicleType: string;
  vehicleCapacity: number;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: any;
  approvedAt?: any;
  expiryDate?: any;
  // Defensive Driving, F.L.O.W.E.R.S & 16-Hour Rule Training & Assessment
  nationalIdOrLicense?: string;
  licenseType?: string;
  yearsOfExperience?: number;
  defensiveDrivingModulesCompleted?: string[];
  flowersInspectionMastered?: boolean;
  sixteenHourRuleAcknowledged?: boolean;
  assessmentScore?: number;
  assessmentCorrectCount?: number;
  assessmentTotalCount?: number;
  assessmentPassed?: boolean;
  trainingCompletedAt?: any;
}

export interface DriverLocation {
  driverId: string;
  driverRecordId?: string | null;
  driverEmail?: string;
  driverName: string;
  lat: number;
  lng: number;
  lastUpdate: any;
  status: 'online' | 'offline' | 'on_trip';
}

export interface PickupPoint {
  id?: string;
  name: string;
  lat: number;
  lng: number;
  defaultDriverId?: string;
  destinationDefaults?: Record<string, string>; // Maps destination name to driverId
}

export interface Driver {
  id?: string;
  name: string;
  phone: string;
  email?: string;
  status: 'active' | 'inactive';
  assignedDestination?: string;
  assignedDestinations?: string[];
  assignedVehicleId?: string;
  joiningDate?: any;
  expiryDate?: any;
  deactivationReason?: string;
}

export type DriverAvailabilityStatus = 'available' | 'busy';

export interface DriverAvailabilitySlot {
  id?: string;
  driverId: string;
  driverUid?: string | null;
  driverEmail?: string | null;
  driverName: string;
  date: string;
  status: DriverAvailabilityStatus;
  note?: string | null;
  updatedBy: string;
  updatedByRole: 'driver' | 'admin';
  updatedAt?: any;
}

export interface Vehicle {
  id?: string;
  plateNumber: string;
  type: string;
  capacity: number;
}

export interface DestinationBase {
  id?: string;
  name: string;
  description?: string;
  lat: number;
  lng: number;
}

export type ShowcaseAlbumCategory = 'fleet' | 'destination' | 'activity';

export interface ShowcasePhoto {
  id?: string;
  uid: string;
  uploaderName: string;
  albumCategory: ShowcaseAlbumCategory;
  albumKey: string;
  spotId?: string | null;
  spotName?: string | null;
  title: string;
  caption?: string | null;
  imageDataUrl: string;
  createdAt?: any;
  updatedAt?: any;
}
