const ejs = require('ejs');
const path = require('path');
const fs = require('fs');

function renderWithLayout(res, view, data = {}) {
  const viewPath = path.join(__dirname, '..', 'views', view + '.ejs');
  const layoutPath = path.join(__dirname, '..', 'views', 'layouts', 'main.ejs');
  ejs.renderFile(viewPath, { ...data, ...res.locals }, {}, (err, body) => {
    if (err) {
      console.error('View render error:', err);
      return res.status(500).send('View render error: ' + err.message);
    }
    ejs.renderFile(layoutPath, { ...data, ...res.locals, body, title: data.title || 'CRM' }, {}, (err2, html) => {
      if (err2) {
        console.error('Layout render error:', err2);
        return res.status(500).send('Layout error: ' + err2.message);
      }
      res.send(html);
    });
  });
}

module.exports = { renderWithLayout };
