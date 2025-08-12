import express from 'express';
import Razorpay from 'razorpay';
import crypto from 'crypto';

const app = express();

// CORS middleware
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
  
  if (req.method === 'OPTIONS') {
    res.sendStatus(200);
  } else {
    next();
  }
});

// JSON parsing middleware
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// Initialize Razorpay instance
const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

// Utility function to verify Razorpay signature
function verifyRazorpaySignature(orderId, paymentId, signature, secret = process.env.RAZORPAY_KEY_SECRET) {
  try {
    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');
    
    return expectedSignature === signature;
  } catch (error) {
    console.error('Signature verification error:', error);
    return false;
  }
}

// POST /create-order
// Accepts JSON body with `amount` (in rupees), `currency` (default INR), and `receipt` (string).
// Creates a Razorpay order using Razorpay's Node.js SDK with the given details.
// Returns the full order JSON response from Razorpay.
app.post('/create-order', async (req, res) => {
  try {
    console.log('POST /create-order - Request body:', req.body);
    const { amount, currency = 'INR', receipt } = req.body;
    
    if (!amount || amount <= 0) {
      console.log('Invalid amount:', amount);
      return res.status(400).json({ error: "Valid amount is required" });
    }

    // Convert amount to paise (Razorpay expects amount in smallest currency unit)
    const amountInPaise = Math.round(amount * 100);
    
    const orderOptions = {
      amount: amountInPaise,
      currency,
      receipt: receipt || `order_${Date.now()}`,
    };

    console.log('Creating Razorpay order with options:', orderOptions);
    const razorpayOrder = await razorpay.orders.create(orderOptions);
    
    console.log('Razorpay order created successfully:', razorpayOrder.id, 'for amount:', amountInPaise);
    
    // Return the full order JSON response from Razorpay
    res.status(201).json(razorpayOrder);
  } catch (error) {
    console.error('Error creating Razorpay order:', error);
    res.status(500).json({ 
      error: error instanceof Error ? error.message : "Failed to create payment order" 
    });
  }
});

// POST /verify-payment
// Accepts JSON body with `razorpay_order_id`, `razorpay_payment_id`, and `razorpay_signature`.
// Verifies the payment signature using Razorpay secret key.
// Returns JSON { success: true } if signature is valid, else { success: false, message: "Invalid signature" }.
app.post('/verify-payment', async (req, res) => {
  try {
    console.log('POST /verify-payment - Request body:', req.body);
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
    
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ 
        success: false, 
        message: "Missing required payment verification parameters" 
      });
    }

    // Verify the payment signature
    const isValidSignature = verifyRazorpaySignature(
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature
    );

    if (!isValidSignature) {
      console.error('Invalid payment signature:', { razorpay_order_id, razorpay_payment_id });
      return res.json({ success: false, message: "Invalid signature" });
    }

    console.log('Payment verified successfully:', {
      payment_id: razorpay_payment_id,
      order_id: razorpay_order_id
    });

    res.json({ success: true });
  } catch (error) {
    console.error('Error verifying payment:', error);
    res.json({ success: false, message: "Invalid signature" });
  }
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ 
    status: 'healthy', 
    razorpay_configured: !!(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
    timestamp: new Date().toISOString() 
  });
});

// Start the server
const PORT = process.env.PORT || 3001;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Razorpay Payment Server running on port ${PORT}`);
  console.log(`Endpoints available:`);
  console.log(`  POST /create-order`);
  console.log(`  POST /verify-payment`);
  console.log(`  GET  /health`);
  console.log(`Environment variables:`)
  console.log(`  RAZORPAY_KEY_ID: ${process.env.RAZORPAY_KEY_ID ? 'Set' : 'Not set'}`);
  console.log(`  RAZORPAY_KEY_SECRET: ${process.env.RAZORPAY_KEY_SECRET ? 'Set' : 'Not set'}`);
});