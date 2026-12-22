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

const userSchema = new mongoose.Schema({
  userId: { type: String, required: true, unique: true },
  name: { type: String, default: '' },
  fatherName: { type: String, default: '' },
  mobile: { type: String, default: '' },
  email: { type: String, default: '' },
  role: { type: String, enum: ['Admin', 'Staff', 'Member'], required: true },
  password: { type: String, default: null },
  plan: { type: String, default: '1 Month' },
  seatNo: { type: String, default: 'Not Assigned' },
  shift: { type: String, default: 'Half Day — Morning' },
  monthlyFee: { type: Number, default: 0 },
  pendingFee: { type: Number, default: 0 },
  joinDate: { type: String, default: '' },     // YYYY-MM-DD
  dob: { type: String, default: '' },          // DD-MM-YYYY
  expiryDate: { type: String, default: '' },   // YYYY-MM-DD (तुलना के लिए)
  address: { type: String, default: '' },
  isDeleted: { type: Boolean, default: false },
  createdBy: { type: String, default: 'System' },
  createdAt: { type: Date, default: Date.now }
});
const User = mongoose.model('User', userSchema);

const feeSchema = new mongoose.Schema({
  memberId: { type: String, required: true },
  memberName: { type: String, default: '' },
  amount: { type: Number, required: true },
  dateStr: { type: String, required: true },
  monthStr: { type: String, required: true },
  collectedBy: { type: String, default: 'Admin' },
  createdAt: { type: Date, default: Date.now }
});
const FeePayment = mongoose.model('FeePayment', feeSchema);

const attendanceSchema = new mongoose.Schema({
  memberId: { type: String, required: true },
  memberName: { type: String, default: '' },
  dateStr: { type: String, required: true },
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

function getTodayIST() {
  const now = new Date();
  const istOffset = 5.5 * 60 * 60 * 1000;
  const istDate = new Date(now.getTime() + istOffset);
  const dateStr = istDate.toISOString().split('T')[0]; // YYYY-MM-DD
  const monthStr = dateStr.slice(0, 7);
  return { dateStr, monthStr };
}

// DD-MM-YYYY को YYYY-MM-DD में बदलने का फंक्शन
function ddmmyyyyToISO(str) {
  if (!str) return '';
  const parts = str.trim().split('-');
  if (parts.length === 3 && parts[0].length === 2 && parts[2].length === 4) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return str;
}

function addDaysToDate(baseDateStr, days) {
  const date = baseDateStr ? new Date(baseDateStr) : new Date();
  if (isNaN(date.getTime())) {
    const { dateStr } = getTodayIST();
    return addDaysToDate(dateStr, days);
  }
  date.setDate(date.getDate() + days);
  return date.toISOString().split('T')[0];
}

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

app.post('/api/create-user', async (req, res) => {
  const { 
    newUserId, name, fatherName, mobile, email, plan, seatNo, shift, 
    monthlyFee, joinDate, dob, expiryDate, address,
    targetRole, createdByRole, createdById 
  } = req.body;

  try {
    if (targetRole === 'Staff' && createdByRole !== 'Admin') {
      return res.status(403).json({ success: false, message: 'Staff ID सिर्फ़ Admin ही बना सकता है!' });
    }
    if (targetRole === 'Member' && !['Admin', 'Staff'].includes(createdByRole)) {
      return res.status(403).json({ success: false, message: 'अनुमति नहीं है!' });
    }
    const exists = await User.findOne({ userId: newUserId });
    if (exists) return res.status(400).json({ success: false, message: 'यह User ID पहले से बनी हुई है!' });

    const { dateStr } = getTodayIST();
    const feeVal = Number(monthlyFee) || 0;
    const isoJoin = ddmmyyyyToISO(joinDate) || dateStr;
    const isoExpiry = ddmmyyyyToISO(expiryDate) || addDaysToDate(isoJoin, 30);

    await User.create({
      userId: newUserId,
      name: name || newUserId,
      fatherName: fatherName || '',
      mobile: mobile || '',
      email: email || '',
      role: targetRole,
      password: null,
      plan: plan || '1 Month',
      seatNo: seatNo || 'Not Assigned',
      shift: shift || 'Half Day — Morning',
      monthlyFee: feeVal,
      pendingFee: feeVal,
      joinDate: isoJoin,
      dob: dob || '',
      expiryDate: isoExpiry,
      address: address || '',
      createdBy: `${createdByRole} (${createdById})`
    });

    res.json({ success: true, message: `${targetRole} (${name || newUserId}) सफलतापूर्वक सेव हो गया है!` });
  } catch (err) {
    res.status(500).json({ success: false, message: 'सर्वर एरर' });
  }
});

app.get('/api/members', async (req, res) => {
  try {
    const { dateStr } = getTodayIST();
    const members = await User.find({ role: 'Member', isDeleted: { $ne: true } }).sort({ createdAt: -1 });

    let activeCount = 0;
    let expiredCount = 0;

    const formattedMembers = members.map(m => {
      const isExpired = m.expiryDate ? m.expiryDate < dateStr : false;
      const status = isExpired ? 'Expired' : 'Active';
      if (isExpired) expiredCount++;
      else activeCount++;

      return {
        userId: m.userId,
        name: m.name,
        fatherName: m.fatherName,
        mobile: m.mobile,
        email: m.email,
        plan: m.plan,
        seatNo: m.seatNo,
        shift: m.shift,
        monthlyFee: m.monthlyFee,
        pendingFee: m.pendingFee,
        joinDate: m.joinDate,
        dob: m.dob,
        expiryDate: m.expiryDate,
        address: m.address,
        status,
        passwordSet: !!m.password,
        createdBy: m.createdBy
      };
    });

    res.json({
      success: true,
      summary: { total: members.length, active: activeCount, expired: expiredCount },
      members: formattedMembers
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'मेंबर्स लाने में त्रुटि' });
  }
});

app.post('/api/members/edit', async (req, res) => {
  const { userId, name, fatherName, mobile, email, plan, seatNo, shift, monthlyFee, pendingFee, expiryDate, address } = req.body;
  try {
    const member = await User.findOne({ userId, role: 'Member' });
    if (!member) return res.status(404).json({ success: false, message: 'मेंबर नहीं मिला!' });

    member.name = name || member.name;
    if (fatherName !== undefined) member.fatherName = fatherName;
    if (mobile !== undefined) member.mobile = mobile;
    if (email !== undefined) member.email = email;
    if (plan) member.plan = plan;
    member.seatNo = seatNo || member.seatNo;
    member.shift = shift || member.shift;
    member.monthlyFee = Number(monthlyFee) || 0;
    if (pendingFee !== undefined) member.pendingFee = Number(pendingFee) || 0;
    if (expiryDate) member.expiryDate = ddmmyyyyToISO(expiryDate);
    if (address !== undefined) member.address = address;

    await member.save();
    res.json({ success: true, message: `${member.name} की जानकारी अपडेट हो गई है!` });
  } catch (err) {
    res.status(500).json({ success: false, message: 'अपडेट करने में त्रुटि' });
  }
});

app.post('/api/members/renew', async (req, res) => {
  const { userId, days, amountPaid, collectedBy } = req.body;
  try {
    const member = await User.findOne({ userId, role: 'Member' });
    if (!member) return res.status(404).json({ success: false, message: 'मेंबर नहीं मिला!' });

    const { dateStr, monthStr } = getTodayIST();
    const baseDate = (member.expiryDate && member.expiryDate >= dateStr) ? member.expiryDate : dateStr;
    const newExpiry = addDaysToDate(baseDate, Number(days) || 30);

    member.expiryDate = newExpiry;
    const paid = Number(amountPaid) || 0;
    if (paid > 0) {
      member.pendingFee = Math.max(0, (member.pendingFee || 0) - paid);
      await FeePayment.create({
        memberId: member.userId,
        memberName: member.name,
        amount: paid,
        dateStr,
        monthStr,
        collectedBy: collectedBy || 'Admin'
      });
    }

    await member.save();
    res.json({ success: true, message: `${member.name} की मेंबरशिप ${newExpiry} तक Renew हो गई है!` });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Renew करने में त्रुटि' });
  }
});

app.post('/api/members/delete', async (req, res) => {
  const { userId, role } = req.body;
  try {
    if (role !== 'Admin') {
      return res.status(403).json({ success: false, message: 'डिलीट करने का अधिकार सिर्फ़ Admin के पास है!' });
    }
    await User.findOneAndUpdate({ userId, role: 'Member' }, { isDeleted: true });
    res.json({ success: true, message: `Member (${userId}) को Recycle Bin में भेज दिया गया है।` });
  } catch (err) {
    res.status(500).json({ success: false, message: 'डिलीट करने में त्रुटि' });
  }
});

app.get('/api/dashboard-stats', async (req, res) => {
  try {
    const { dateStr, monthStr } = getTodayIST();

    const totalMembers = await User.countDocuments({ role: 'Member', isDeleted: { $ne: true } });
    const presentToday = await Attendance.countDocuments({ dateStr });

    const todayPayments = await FeePayment.find({ dateStr });
    const todayCollection = todayPayments.reduce((sum, p) => sum + (p.amount || 0), 0);

    const membersWithPending = await User.find({ role: 'Member', isDeleted: { $ne: true } });
    const pendingFees = membersWithPending.reduce((sum, m) => sum + (m.pendingFee || 0), 0);

    const monthPayments = await FeePayment.find({ monthStr });
    const thisMonthCollection = monthPayments.reduce((sum, p) => sum + (p.amount || 0), 0);

    const allPayments = await FeePayment.find();
    const totalRevenue = allPayments.reduce((sum, p) => sum + (p.amount || 0), 0);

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
      stats: { totalMembers, presentToday, todayCollection, pendingFees, thisMonthCollection, totalRevenue },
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
