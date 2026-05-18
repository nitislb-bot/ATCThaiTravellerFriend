export type Destination = string;
export type VehicleType = string;
export type RegistrationStatus = 'pending' | 'verified' | 'acknowledged' | 'assigned' | 'en_route' | 'completed' | 'cancelled' | 'rejected';

export interface Registration {
  id?: string;
  uid: string;
  fullName: string;
  phoneNumber: string;
  destination: Destination;
  travelDate: string;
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
}

export interface UserProfile {
  uid: string;
  email: string;
  name?: string;
  role: 'admin' | 'user' | 'driver';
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
  position?: string;
  lastActive?: any;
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
}

export interface DriverLocation {
  driverId: string;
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
