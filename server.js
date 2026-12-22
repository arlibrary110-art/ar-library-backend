const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

const MONGO_URI = "mongodb+srv://arlibrary1709_db_user:UJiePw2aqcQpYNuG@cluster0.sirjyzp.mongodb.net/ar_library?retryWrites=true&w=majority";

mongoose.connect(MONGO_URI)
  .then(() => {
    console.log("MongoDB से सफलतापूर्वक जुड़ गया है!");
    createDefaultAdmin();
  })
  .catch((err) => console.log("MongoDB कनेक्शन एरर:", err));

// 1. यूज़र डेटा मॉडल (Admin, Staff, Member)
const userSchema = new mongoose.Schema({
  userId: { type: String, required: true, unique: true },
  name: { type: String, default: '' },
  role: { type: String, enum: ['Admin', 'Staff', 'Member'], required: true },
  password: { type: String, default: null },
  seatNo: { type: String, default: 'Not Assigned' },
  shift: { type: String, default: 'Full Day' },
  monthlyFee: { type: Number, default: 0 },
  pendingFee: { type: Number, default: 0 },
  isDeleted: { type: Boolean, default: false },
  createdBy: { type: String, default: 'System' },
  createdAt: { type: Date, default: Date.now }
});
const User = mongoose.model('User', userSchema);

// 2. फीस पेमेंट रिकॉर्ड (Today, This Month & Total Revenue की सटीक गिनती के लिए)
const feeSchema = new mongoose.Schema({
  memberId: { type: String, required: true },
  memberName: { type: String, default: '' },
  amount: { type: Number, required: true },
  dateStr: { type: String, required: true },   // उदा. "2026-12-22"
  monthStr: { type: String, required: true },  // उदा. "2026-12"
  collectedBy: { type: String, default: 'Admin' },
  createdAt: { type: Date, default: Date.now }
});
const FeePayment = mongoose.model('FeePayment', feeSchema);

// 3. दैनिक हाज़िरी रिकॉर्ड (Present Today की सटीक गिनती के लिए)
const attendanceSchema = new mongoose.Schema({
  memberId: { type: String, required: true },
  memberName: { type: String, default: '' },
  dateStr: { type: String, required: true },   // उदा. "2026-12-22"
  inTime: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now }
});
const Attendance = mongoose.model('Attendance', attendanceSchema);

async function createDefaultAdmin() {
  const existingAdmin = await User.findOne({ role: 'Admin' });
  if (!existingAdmin) {
    await User.create({
      userId: 'admin',
      name: 'Main Admin',
      role: 'Admin',
      password: 'admin123'
    });
  }
}

// भारत के समय (IST) के अनुसार आज की तारीख और महीना निकालने का फंक्शन
function getTodayIST() {
  const now = new Date();
  const istOffset = 5.5 * 60 * 60 * 1000;
  const istDate = new Date(now.getTime() + istOffset);
  const dateStr = istDate.toISOString().split('T')[0]; // YYYY-MM-DD
  const monthStr = dateStr.slice(0, 7);                // YYYY-MM
  return { dateStr, monthStr };
}

// Login API
app.post('/api/login', async (req, res) => {
  const { userId, password, role } = req.body;
  try {
    const user = await User.findOne({ userId, role, isDeleted: { $ne: true } });
    if (!user) return res.status(404).json({ success: false, message: `${role} ID नहीं मिली!` });
    if (!user.password) {
      return res.status(400).json({ 
        success: false, 
        needSetup: true,
        message: 'आपका पासवर्ड अभी नहीं बना है। कृपया "पहली बार पासवर्ड बनाएं" पर क्लिक करें।' 
      });
    }
    if (user.password !== password) return res.status(401).json({ success: false, message: 'पासवर्ड गलत है!' });
    res.json({ success: true, message: 'लॉगिन सफल!', user: { userId: user.userId, name: user.name, role: user.role } });
  } catch (err) {
    res.status(500).json({ success: false, message: 'सर्वर एरर' });
  }
});

// पहली बार पासवर्ड बनाने की API
app.post('/api/set-password', async (req, res) => {
  const { userId, newPassword, role } = req.body;
  try {
    const user = await User.findOne({ userId, role, isDeleted: { $ne: true } });
    if (!user) return res.status(404).json({ success: false, message: `यह ${role} ID मौजूद नहीं है।` });
    if (user.password) return res.status(400).json({ success: false, message: 'इस ID का पासवर्ड पहले से बना हुआ है।' });
    user.password = newPassword;
    await user.save();
    res.json({ success: true, message: 'पासवर्ड सफलतापूर्वक सेव हो गया है! अब आप लॉगिन कर सकते हैं।' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'सर्वर एरर' });
  }
});

// नई Staff या Member ID बनाने की API
app.post('/api/create-user', async (req, res) => {
  const { newUserId, name, targetRole, createdByRole, createdById } = req.body;
  try {
    if (targetRole === 'Staff' && createdByRole !== 'Admin') {
      return res.status(403).json({ success: false, message: 'Staff ID सिर्फ़ Admin ही बना सकता है!' });
    }
    if (targetRole === 'Member' && !['Admin', 'Staff'].includes(createdByRole)) {
      return res.status(403).json({ success: false, message: 'अनुमति नहीं है!' });
    }
    const exists = await User.findOne({ userId: newUserId });
    if (exists) return res.status(400).json({ success: false, message: 'यह User ID पहले से बनी हुई है!' });

    await User.create({
      userId: newUserId,
      name: name || newUserId,
      role: targetRole,
      password: null,
      createdBy: `${createdByRole} (${createdById})`
    });

    res.json({ success: true, message: `${targetRole} ID (${newUserId}) बन गई है!` });
  } catch (err) {
    res.status(500).json({ success: false, message: 'सर्वर एरर' });
  }
});

// Dashboard के सभी 6 सटीक आंकड़ों की API
app.get('/api/dashboard-stats', async (req, res) => {
  try {
    const { dateStr, monthStr } = getTodayIST();

    // 1. Total Members (जो डिलीट नहीं हैं)
    const totalMembers = await User.countDocuments({ role: 'Member', isDeleted: { $ne: true } });

    // 2. Present Today (आज की हाज़िरी)
    const presentToday = await Attendance.countDocuments({ dateStr });

    // 3. Today Collection (आज जमा हुई कुल फीस)
    const todayPayments = await FeePayment.find({ dateStr });
    const todayCollection = todayPayments.reduce((sum, p) => sum + (p.amount || 0), 0);

    // 4. Pending Fees (सभी मेंबर्स की बकाया फीस का कुल योग)
    const membersWithPending = await User.find({ role: 'Member', isDeleted: { $ne: true } });
    const pendingFees = membersWithPending.reduce((sum, m) => sum + (m.pendingFee || 0), 0);

    // 5. This Month Collection (इस महीने की कुल जमा फीस)
    const monthPayments = await FeePayment.find({ monthStr });
    const thisMonthCollection = monthPayments.reduce((sum, p) => sum + (p.amount || 0), 0);

    // 6. Total Revenue (अब तक की कुल आमदनी)
    const allPayments = await FeePayment.find();
    const totalRevenue = allPayments.reduce((sum, p) => sum + (p.amount || 0), 0);

    // हाल ही में बनी IDs
    const recentUsers = await User.find({ role: { $in: ['Staff', 'Member'] }, isDeleted: { $ne: true } })
      .sort({ createdAt: -1 })
      .limit(8)
      .select('userId name role password createdBy');

    const formattedRecent = recentUsers.map(u => ({
      userId: u.userId,
      name: u.name,
      role: u.role,
      passwordSet: !!u.password,
      createdBy: u.createdBy
    }));

    res.json({
      success: true,
      stats: {
        totalMembers,
        presentToday,
        todayCollection,
        pendingFees,
        thisMonthCollection,
        totalRevenue
      },
      recentUsers: formattedRecent
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'डेटा लाने में त्रुटि' });
  }
});

app.get('/', (req, res) => {
  res.send('AR Library Backend Server चल रहा है!');
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
