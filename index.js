const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const { body, validationResult } = require('express-validator');
const db = require('./database');

const app = express();
const PORT = process.env.PORT || 3001;
const API_KEY = process.env.API_SECRET;


// function checkApiKey(req, res, next) {
//   const apiKey = req.query.api_key || req.headers['x-api-key'];

//   if (apiKey === API_KEY) {
//     next();
//   } else {
//     res.status(403).send('Forbidden: Invalid API Key');
//   }
// }

// Middleware
app.use(cors());
// app.use(checkApiKey)
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// Error handling middleware
const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }
  next();
};

// Customer routes
app.get('/api/customers', async (req, res) => {
  try {
    const customers = await db.getAllCustomers();
    res.json(customers);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/customers', [
  body('firstName').notEmpty().trim().withMessage('First name is required'),
  body('lastName').notEmpty().trim().withMessage('Last name is required'),
  body('phone').notEmpty().trim().withMessage('Phone number is required'),
  body('email').isEmail().normalizeEmail().withMessage('Valid email is required'),
  body('address').notEmpty().trim().withMessage('Address is required')
], handleValidationErrors, async (req, res) => {
  try {
    const customer = await db.createCustomer(req.body);
    res.status(201).json(customer);
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      res.status(409).json({ error: 'Email already exists' });
    } else {
      res.status(500).json({ error: error.message });
    }
  }
});

// Product routes
app.get('/api/products', async (req, res) => {
  try {
    const products = await db.getAllProducts();
    res.json(products);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/products', [
  body('productNumber').notEmpty().trim().withMessage('Product number is required'),
  body('productDescription').notEmpty().trim().withMessage('Product description is required'),
  body('price').isNumeric().withMessage('Price must be a valid number')
], handleValidationErrors, async (req, res) => {
  try {
    const product = await db.createProduct(req.body);
    res.status(201).json(product);
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      res.status(409).json({ error: 'Product number already exists' });
    } else {
      res.status(500).json({ error: error.message });
    }
  }
});

app.put('/api/products/:id', [
  body('productNumber').notEmpty().trim().withMessage('Product number is required'),
  body('productDescription').notEmpty().trim().withMessage('Product description is required'),
  body('price').isNumeric().withMessage('Price must be a valid number')
], handleValidationErrors, async (req, res) => {
  try {
    const product = await db.updateProduct(req.params.id, req.body);
    res.json(product);
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      res.status(409).json({ error: 'Product number already exists' });
    } else {
      res.status(500).json({ error: error.message });
    }
  }
});

app.delete('/api/products/:id', async (req, res) => {
  try {
    const result = await db.deleteProduct(req.params.id);
    if (result.deleted) {
      res.json({ message: 'Product deleted successfully' });
    } else {
      res.status(404).json({ error: 'Product not found' });
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/orders', async (req, res) => {
    try {
    const orders = await db.getAllOrderProducts();
    res.json(orders);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
})

// Order routes
app.get('/api/orderproducts', async (req, res) => {
  try {
    const orders = await db.getAllOrderProducts();
    res.json(orders);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/orderproducts', [
  body('customer.firstName').notEmpty().trim().withMessage('First name is required'),
  body('customer.lastName').notEmpty().trim().withMessage('Last name is required'),
  body('customer.phone').notEmpty().trim().withMessage('Phone number is required'),
  body('customer.email').isEmail().normalizeEmail().withMessage('Valid email is required'),
  body('customer.address').notEmpty().trim().withMessage('Address is required'),
  body('items').isArray({ min: 1 }).withMessage('At least one item is required'),
  body('items.*.productId').isNumeric().withMessage('Product ID must be a number'),
  body('items.*.quantity').isInt({ min: 1 }).withMessage('Quantity must be at least 1'),
  body('items.*.price').isNumeric().withMessage('Price must be a valid number')
], handleValidationErrors, async (req, res) => {
  try {
    // Create or get customer
    const customer = await db.createCustomer(req.body.customer);
    // Create or get order
    const order = await db.createOrder(customer.id);
    console.log(order)
    
    // Create orders
    const orderProductData = {
      customerId: customer.id,
      items: req.body.items,
      orderId: order.id
    };
    
    const orderProducts = await db.createOrderProduct(orderProductData);
    res.status(201).json({
      customer,
      orders: orderProducts,
      total: req.body.items.reduce((sum, item) => sum + (item.quantity * item.price), 0)
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Dashboard route
app.get('/api/dashboard', async (req, res) => {
  try {
    const stats = await db.getDashboardStats();
    const orders = await db.getAllOrders();
    res.json(orders);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// Error handling
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Something went wrong!' });
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
  console.log(`API endpoints available at http://localhost:${PORT}/api`);
});