require('dotenv').config(); // MUST be the first line
const express = require('express');
const mongoose = require('mongoose');
const twilio = require('twilio');
const cors = require('cors');

const app = express();

// Middleware
app.use(express.json());

// FIXED: Updated CORS to explicitly accept traffic from both common React ports (3000 and 5173)
app.use(cors({
  origin: ['http://localhost:3000', 'http://localhost:5173'],
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

// 1. MongoDB Connection with Network/Firewall Bypassing Flags
mongoose.connect(process.env.MONGODB_URI, {
  serverSelectionTimeoutMS: 5000, // Stops the 10-second infinite loop if blocked
  family: 4                       // Forces IPv4 resolution to break through strict local firewalls
})
  .then(() => console.log('✅ Connected to MongoDB successfully!'))
  .catch((err) => {
    console.error('❌ MongoDB Connection Error:', err.message);
    console.log('💡 TIP: If it still fails, your current network is blocking port 27017. Try switching to a Mobile Hotspot.');
  });

// 2. Schema Definition
const BookingSchema = new mongoose.Schema({
  patientName: { type: String, required: true },
  patientPhone: { type: String, required: true },
  doctorName: { type: String, required: true },
  status: { type: String, default: 'Confirmed' },
  createdAt: { type: Date, default: Date.now }
});
const Booking = mongoose.model('Booking', BookingSchema);

// 3. Twilio Client Initialization
const accountSid = process.env.TWILIO_ACCOUNT_SID;
const authToken = process.env.TWILIO_AUTH_TOKEN;

if (!accountSid || !accountSid.startsWith('AC')) {
    console.error('❌ ERROR: Invalid Twilio Account SID. Check your .env file.');
}
const client = new twilio(accountSid, authToken);

// 4. Booking Route
app.post('/api/book', async (req, res) => {
  const { patientName, patientPhone, doctorName } = req.body;

  console.log(`\n📩 Received booking request for: ${patientName} (${patientPhone})`);

  try {
    // A. Save to Database
    const newBooking = await Booking.create({ patientName, patientPhone, doctorName });
    console.log('💾 Booking saved to MongoDB ');

    // B. Sanitize Phone Number for Twilio Sandbox
    // Formats it cleanly to prevent 'whatsapp:whatsapp:+91...' duplication errors
    let cleanPhone = patientPhone.trim();
    if (!cleanPhone.startsWith('whatsapp:')) {
      cleanPhone = `whatsapp:${cleanPhone}`;
    }

    // C. Send WhatsApp Notification
    await client.messages.create({
      from: process.env.TWILIO_WHATSAPP_NUMBER, 
      to: cleanPhone,
      body: `Hi ${patientName}, your booking for Dr. ${doctorName} is CONFIRMED. Ref ID: ${newBooking._id}`
    });

    console.log('📱 WhatsApp notification sent successfully!');

    res.status(200).json({ 
      success: true, 
      message: "Booking confirmed !"  
    });

  } catch (error) {
    console.error('❌ SERVER ERROR:', error.message);

    res.status(500).json({ 
      success: false, 
      error: error.message,
      tip: "If the DB saved but this failed, double-check your Twilio Auth Token or Sandbox activation status."
    });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`🚀 Server is running on port ${PORT}`);
});