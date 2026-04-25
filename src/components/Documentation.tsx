import React from 'react';
import { Table, Layout, Settings, FileSpreadsheet, Info, Car } from 'lucide-react';
import { motion } from 'motion/react';

export default function Documentation() {
  return (
    <div className="w-full max-w-4xl space-y-12 pb-20">
      <motion.section 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="space-y-6"
      >
        <div className="flex items-center gap-3 text-indigo-600">
          <FileSpreadsheet className="w-8 h-8" />
          <h2 className="text-2xl font-bold">Data Schema & Business Logic</h2>
        </div>
        <div className="overflow-x-auto bg-white rounded-2xl shadow-lg border border-gray-100">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-indigo-50 text-indigo-900">
                <th className="p-4 border-b font-bold">Field Name</th>
                <th className="p-4 border-b font-bold">Type</th>
                <th className="p-4 border-b font-bold">Description</th>
                <th className="p-4 border-b font-bold">Constraint</th>
              </tr>
            </thead>
            <tbody className="text-gray-700">
              <tr className="hover:bg-gray-50 transition-colors">
                <td className="p-4 border-b font-mono text-sm">Destination</td>
                <td className="p-4 border-b">Enum</td>
                <td className="p-4 border-b">SLB HIB base / SLB SIB base</td>
                <td className="p-4 border-b">Required</td>
              </tr>
              <tr className="hover:bg-gray-50 transition-colors">
                <td className="p-4 border-b font-mono text-sm">TravelDate</td>
                <td className="p-4 border-b">DateTime</td>
                <td className="p-4 border-b">วันที่และเวลาเดินทาง</td>
                <td className="p-4 border-b">Min 12 hrs in advance</td>
              </tr>
              <tr className="hover:bg-gray-50 transition-colors">
                <td className="p-4 border-b font-mono text-sm">VehicleType</td>
                <td className="p-4 border-b">Enum</td>
                <td className="p-4 border-b">Sedan (4), Van (11), Bus (32)</td>
                <td className="p-4 border-b">Admin Assigned</td>
              </tr>
              <tr className="hover:bg-gray-50 transition-colors">
                <td className="p-4 border-b font-mono text-sm">PickupPoint</td>
                <td className="p-4 border-b">Text</td>
                <td className="p-4 border-b">จุดรับ (Clustered by Area)</td>
                <td className="p-4 border-b">Max 10 pax per point</td>
              </tr>
            </tbody>
          </table>
        </div>
      </motion.section>

      <motion.section 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="space-y-6"
      >
        <div className="flex items-center gap-3 text-indigo-600">
          <Settings className="w-8 h-8" />
          <h2 className="text-2xl font-bold">System Logic & Rules</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white p-6 rounded-2xl shadow-lg border border-gray-100 space-y-4">
            <h3 className="text-lg font-bold flex items-center gap-2">
              <Layout className="w-5 h-5 text-indigo-500" /> Booking Constraints
            </h3>
            <ul className="list-disc list-inside text-gray-600 space-y-2 text-sm">
              <li><b>12-Hour Rule:</b> Tickets must be created at least 12 hours before the travel time.</li>
              <li><b>Destination:</b> Employees must choose between SLB HIB base or SLB SIB base.</li>
              <li><b>GPS Required:</b> Location is used to group employees into optimal pickup points.</li>
            </ul>
          </div>
          <div className="bg-white p-6 rounded-2xl shadow-lg border border-gray-100 space-y-4">
            <h3 className="text-lg font-bold flex items-center gap-2">
              <Car className="w-5 h-5 text-indigo-500" /> Vehicle Assignment
            </h3>
            <ul className="list-disc list-inside text-gray-600 space-y-2 text-sm">
              <li><b>Sedan:</b> Capacity for 4 people.</li>
              <li><b>Van:</b> Capacity for 11 people.</li>
              <li><b>Bus:</b> Capacity for 32 people.</li>
              <li><b>Admin Focus:</b> Daily assignment based on passenger volume per route.</li>
            </ul>
          </div>
        </div>
      </motion.section>

      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.2 }}
        className="bg-indigo-900 text-white p-8 rounded-3xl shadow-2xl relative overflow-hidden"
      >
        <div className="relative z-10 space-y-4">
          <h2 className="text-2xl font-bold">คำแนะนำเพิ่มเติมสำหรับ Logistics</h2>
          <p className="text-indigo-200">
            เพื่อให้พนักงานใช้งานง่ายที่สุด ควรใช้ <b>QR Code</b> แปะไว้ที่จุดประชาสัมพันธ์ 
            เพื่อให้พนักงานสแกนแล้วเข้าสู่หน้า Form ได้ทันทีโดยไม่ต้อง Login (ถ้าตั้งค่าเป็น Public App)
          </p>
          <div className="flex gap-4 pt-4">
            <div className="bg-indigo-800/50 p-4 rounded-xl border border-indigo-700">
              <p className="text-xs text-indigo-300 uppercase font-bold tracking-wider mb-1">Tip</p>
              <p className="text-sm">ใช้ Map View ใน AppSheet เพื่อดูการกระจายตัวของพนักงานตามพิกัด GPS</p>
            </div>
          </div>
        </div>
        <div className="absolute -right-20 -bottom-20 w-64 h-64 bg-indigo-500/20 rounded-full blur-3xl"></div>
      </motion.div>
    </div>
  );
}
