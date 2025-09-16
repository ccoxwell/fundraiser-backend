const sqlite3 = require('sqlite3').verbose();
const path = require('path');

class Database {
  constructor() {
    this.db = new sqlite3.Database(path.join(__dirname, 'fundraiser.db'));
    this.init();
  }

  init() {
    // Enable foreign keys
    this.db.run('PRAGMA foreign_keys = ON');

    // Create customers table
    this.db.run(`
      CREATE TABLE IF NOT EXISTS customers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        firstName TEXT NOT NULL,
        lastName TEXT NOT NULL,
        phone TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        address TEXT NOT NULL,
        At DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Create products table
    this.db.run(`
      CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        productNumber TEXT UNIQUE NOT NULL,
        productDescription TEXT NOT NULL,
        price DECIMAL(10,2) NOT NULL
      )
    `);

    // Create orders table
    this.db.run(`
      CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
        customerId INTEGER NOT NULL,
        FOREIGN KEY (customerId) REFERENCES customers (id)
      )
    `);

    // Create orderproducts table
    this.db.run(`
      CREATE TABLE IF NOT EXISTS orderproducts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        customerId INTEGER NOT NULL,
        productId INTEGER NOT NULL,
        orderId INTEGER NOT NULL,
        quantity INTEGER NOT NULL,
        total DECIMAL(10,2) NOT NULL,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (customerId) REFERENCES customers (id),
        FOREIGN KEY (productId) REFERENCES products (id),
        FOREIGN KEY (orderId) REFERENCES orders (id)
      )
    `);

    // Insert sample products if table is empty
    this.db.get('SELECT COUNT(*) as count FROM products', (err, row) => {
      if (!err && row.count === 0) {
        const sampleProducts = [
          { productNumber: 'FUN001', productDescription: 'Chocolate Candy Bar', price: 2.50 },
          { productNumber: 'FUN002', productDescription: 'Cookie Dough Tub', price: 12.00 },
          { productNumber: 'FUN003', productDescription: 'Popcorn Tin', price: 15.00 },
          { productNumber: 'FUN004', productDescription: 'Gift Wrapping Paper Roll', price: 8.00 },
          { productNumber: 'FUN005', productDescription: 'Scented Candle', price: 10.00 }
        ];

        const stmt = this.db.prepare(`
          INSERT INTO products (productNumber, productDescription, price)
          VALUES (?, ?, ?)
        `);

        sampleProducts.forEach(product => {
          stmt.run(product.productNumber, product.productDescription, product.price);
        });

        stmt.finalize();
      }
    });
  }

  // Customer methods
  createCustomer(customerData) {
    return new Promise((resolve, reject) => {
      const { firstName, lastName, phone, email, address } = customerData;

      // First check if customer exists by email
      this.db.get('SELECT * FROM customers WHERE email = ?', [email], (err, row) => {
        if (err) {
          reject(err);
          return;
        }

        if (row) {
          resolve(row);
          return;
        }

        // Create new customer
        this.db.run(
          `INSERT INTO customers (firstName, lastName, phone, email, address)
           VALUES (?, ?, ?, ?, ?)`,
          [firstName, lastName, phone, email, address],
          function (err) {
            if (err) {
              reject(err);
            } else {
              resolve({ id: this.lastID, ...customerData });
            }
          }
        );
      });
    });
  }

  getAllCustomers() {
    return new Promise((resolve, reject) => {
      this.db.all('SELECT * FROM customers ORDER BY createdAt DESC', (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });
  }

  // Product methods
  getAllProducts() {
    return new Promise((resolve, reject) => {
      this.db.all('SELECT * FROM products ORDER BY productNumber', (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });
  }

  createProduct(productData) {
    return new Promise((resolve, reject) => {
      const { productNumber, productDescription, price } = productData;
      this.db.run(
        `INSERT INTO products (productNumber, productDescription, price)
         VALUES (?, ?, ?)`,
        [productNumber, productDescription, price],
        function (err) {
          if (err) reject(err);
          else resolve({ id: this.lastID, ...productData });
        }
      );
    });
  }

  updateProduct(id, productData) {
    return new Promise((resolve, reject) => {
      const { productNumber, productDescription, price } = productData;
      this.db.run(
        `UPDATE products SET productNumber = ?, productDescription = ?, price = ?
         WHERE id = ?`,
        [productNumber, productDescription, price, id],
        function (err) {
          if (err) reject(err);
          else resolve({ id, ...productData });
        }
      );
    });
  }

  deleteProduct(id) {
    return new Promise((resolve, reject) => {
      this.db.run('DELETE FROM products WHERE id = ?', [id], function (err) {
        if (err) reject(err);
        else resolve({ deleted: this.changes > 0 });
      });
    });
  }

  createOrder(customerId) {
    return new Promise((resolve, reject) => {
      // Create new order
      this.db.run(
        `INSERT INTO orders (customerId)
           VALUES (?)`,
        [customerId],
        function (err) {
          if (err) {
            reject(err);
          } else {
            resolve({ id: this.lastID, customerId });
          }
        }
      );
    });
  }

  // createOrder(orderData) {
  //   return new Promise((resolve, reject) => {
  //     const customerId = orderData;

  //     const stmt = this.db.prepare(`INSERT INTO orders (customerId)
  //       VALUES (?)`)
  //   })
  // }

  // Order methods
  createOrderProduct(orderData) {
    return new Promise((resolve, reject) => {
      const { customerId, items, orderId } = orderData;

      const stmt = this.db.prepare(`
        INSERT INTO orderproducts (customerId, productId, quantity, total, orderId)
        VALUES (?, ?, ?, ?, ?)
      `);

      const orderProducts = [];
      let completed = 0;

      items.forEach(item => {
        const total = item.quantity * item.price;
        stmt.run(customerId, item.productId, item.quantity, total, orderId, function (err) {
          if (err) {
            reject(err);
            return;
          }

          orderProducts.push({
            id: this.lastID,
            customerId,
            productId: item.productId,
            quantity: item.quantity,
            total,
            orderId
          });

          completed++;
          if (completed === items.length) {
            stmt.finalize();
            resolve(orderProducts);
          }
        });
      });
    });
  }

  getAllOrderProducts() {
    return new Promise((resolve, reject) => {
      this.db.all(`
        SELECT 
          o.*,
          c.firstName,
          c.lastName,
          c.email,
          p.productDescription,
          p.price
        FROM orderproducts o
        JOIN customers c ON o.customerId = c.id
        JOIN products p ON o.productId = p.id
        ORDER BY o.timestamp DESC
      `, (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });
  }

  getAllOrders() {
    return new Promise((resolve, reject) => {
      this.db.all(`SELECT 
    o.id AS order_id,
    o.timestamp AS order_date,
    
    c.firstName || ' ' || c.lastName AS customer_name,
    c.phone,
    c.email,
    
    p.productDescription,
    op.quantity,
    op.total AS line_total
    
FROM orders o
JOIN customers c ON o.customerId = c.id
JOIN orderproducts op ON o.id = op.orderId
JOIN products p ON op.productId = p.id
ORDER BY o.id, op.id;`, (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      })
    })
  }

  // Dashboard statistics
  getDashboardStats() {
    return new Promise((resolve, reject) => {
      // const queries = [
      //   'SELECT COUNT(*) as totalCustomers FROM customers',
      //   'SELECT COUNT(*) as totalProducts FROM products',
      //   'SELECT COUNT(*) as totalOrders FROM orders',
      //   `SELECT 
      //      p.productDescription, 
      //      SUM(o.quantity) as totalSold,
      //      SUM(o.total) as revenue
      //    FROM orders o
      //    JOIN products p ON o.productId = p.id
      //    GROUP BY o.productId
      //    ORDER BY totalSold DESC
      //    LIMIT 5`
      // ];

      const queries = [
        `SELECT COUNT(*) as totalCustomers FROM customers`,
        `SELECT COUNT(*) as totalOrders FROM orders`
      ]

      const results = {};
      let completed = 0;

      this.db.get(queries[0], (err, row) => {
        if (err) reject(err);
        else {
          results.totalCustomers = row.totalCustomers;
          if (++completed === 5) resolve(results);
        }
      });

      this.db.get(queries[1], (err, row) => {
        if (err) reject(err);
        else {
          results.totalProducts = row.totalProducts;
          if (++completed === 5) resolve(results);
        }
      });

      this.db.get(queries[2], (err, row) => {
        if (err) reject(err);
        else {
          results.totalOrders = row.totalOrders;
          if (++completed === 5) resolve(results);
        }
      });

      this.db.get(queries[3], (err, row) => {
        if (err) reject(err);
        else {
          results.totalRevenue = row.totalRevenue || 0;
          if (++completed === 5) resolve(results);
        }
      });

      this.db.all(queries[4], (err, rows) => {
        if (err) reject(err);
        else {
          results.topProducts = rows;
          if (++completed === 5) resolve(results);
        }
      });
    });
  }
}

module.exports = new Database();