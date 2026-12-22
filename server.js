const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

// आपका MongoDB Connection Link
const MONGO_URI = "mongodb+srv://arlibrary1709_db_user:UJiePw2aqcQpYNuG@cluster0.sirjyzp.mongodb.net/ar_library?retryWrites=true&w=majority";

mongoose.connect(MONGO_URI)
  .then(() => {
    console.log("MongoDB से सफलतापूर्वक जुड़ गया है!");
    createDefaultAdmin();
  })
  .catch((err) => console.log("MongoDB कनेक्शन एरर:", err));

// यूज़र डेटा मॉडल (Admin, Staff, Member सबके लिए)
const userSchema = new mongoose.Schema({
  userId: { type: String, required: true, unique: true },
  name: { type: String, default: '' },
  role: { type: String, enum: ['Admin', 'Staff', 'Member'], required: true },
  password: { type: String, default: null }, // Staff और Member के लिए शुरू में खाली रहेगा
  createdBy: { type: String, default: 'System' },
  createdAt: { type: Date, default: Date.now }
});

const User = mongoose.model('User', userSchema);

// पहली बार सर्वर चलने पर डिफ़ॉल्ट Admin बनाना
async function createDefaultAdmin() {
  const existingAdmin = await User.findOne({ role: 'Admin' });
  if (!existingAdmin) {
    await User.create({
      userId: 'admin',
      name: 'Main Admin',
      role: 'Admin',
      password: 'admin123'
    });
    console.log("डिफ़ॉल्ट Admin तैयार: ID = admin, Password = admin123");
  }
}

// 1. Login API (Admin, Staff, Member तीनों के लिए)
app.post('/api/login', async (req, res) => {
  const { userId, password, role } = req.body;
  try {
    const user = await User.findOne({ userId, role });
    if (!user) {
      return res.status(404).json({ success: false, message: `${role} ID नहीं मिली!` });
    }
    if (!user.password) {
      return res.status(400).json({ 
        success: false, 
        needSetup: true,
        message: 'आपका पासवर्ड अभी नहीं बना है। कृपया "पहली बार पासवर्ड बनाएं" पर क्लिक करके अपना पासवर्ड सेट करें।' 
      });
    }
    if (user.password !== password) {
      return res.status(401).json({ success: false, message: 'पासवर्ड गलत है!' });
    }
    res.json({ success: true, message: 'लॉगिन सफल!', user: { userId: user.userId, name: user.name, role: user.role } });
  } catch (err) {
    res.status(500).json({ success: false, message: 'सर्वर एरर' });
  }
});

// 2. पहली बार पासवर्ड बनाने की API (Staff और Member के लिए)
app.post('/api/set-password', async (req, res) => {
  const { userId, newPassword, role } = req.body;
  try {
    const user = await User.findOne({ userId, role });
    if (!user) {
      return res.status(404).json({ success: false, message: `यह ${role} ID मौजूद नहीं है। पहले Admin या Staff से ID बनवाएं।` });
    }
    if (user.password) {
      return res.status(400).json({ success: false, message: 'इस ID का पासवर्ड पहले से बना हुआ है। सीधे लॉगिन करें।' });
    }
    user.password = newPassword;
    await user.save();
    res.json({ success: true, message: 'पासवर्ड सफलतापूर्वक सेव हो गया है! अब आप लॉगिन कर सकते हैं।' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'सर्वर एरर' });
  }
});

// 3. नई Staff या Member ID बनाने की API
app.post('/api/create-user', async (req, res) => {
  const { newUserId, name, targetRole, createdByRole, createdById } = req.body;
  try {
    // नियम जांच: Staff ID सिर्फ़ Admin बना सकता है
    if (targetRole === 'Staff' && createdByRole !== 'Admin') {
      return res.status(403).json({ success: false, message: 'Staff ID सिर्फ़ Admin ही बना सकता है!' });
    }
    // नियम जांच: Member ID सिर्फ़ Admin या Staff बना सकता है
    if (targetRole === 'Member' && !['Admin', 'Staff'].includes(createdByRole)) {
      return res.status(403).json({ success: false, message: 'आपको Member ID बनाने की अनुमति नहीं है!' });
    }

    const exists = await User.findOne({ userId: newUserId });
    if (exists) {
      return res.status(400).json({ success: false, message: 'यह User ID पहले से बनी हुई है!' });
    }

    await User.create({
      userId: newUserId,
      name: name || newUserId,
      role: targetRole,
      password: null, // पासवर्ड खाली रहेगा, यूज़र खुद बनाएगा
      createdBy: `${createdByRole} (${createdById})`
    });

    res.json({ success: true, message: `${targetRole} ID (${newUserId}) बन गई है! अब यूज़र खुद अपना पासवर्ड सेट कर सकता है।` });
  } catch (err) {
    res.status(500).json({ success: false, message: 'सर्वर एरर' });
  }
});

// सर्वर चालू होने की जांच के लिए
app.get('/', (req, res) => {
  res.send('AR Library Backend Server चल रहा है!');
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
