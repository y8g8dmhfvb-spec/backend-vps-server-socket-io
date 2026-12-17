/**
 * أداة للتحقق من صحة المدخلات وتهذيبها (Input Validation & Sanitization)
 * تضمن سلامة الحقول ومنع ثغرات الحقن (Injection) وحشو الذاكرة قبل معالجة أي طلب.
 */

const validate = (schema) => {
  return (req, res, next) => {
    const source = req.method === 'GET' ? req.query : req.body || {};
    const errors = [];

    for (const [field, rules] of Object.entries(schema)) {
      const value = source[field];

      // فحص الحقول الإلزامية
      if (rules.required && (value === undefined || value === null || value === '')) {
        errors.push(`الحقل '${field}' مطلوب.`);
        continue;
      }

      if (value !== undefined && value !== null && value !== '') {
        // فحص النوع
        if (rules.type === 'string' && typeof value !== 'string') {
          errors.push(`الحقل '${field}' يجب أن يكون نصياً.`);
        } else if (rules.type === 'number' && isNaN(Number(value))) {
          errors.push(`الحقل '${field}' يجب أن يكون رقماً.`);
        } else if (rules.type === 'boolean' && typeof value !== 'boolean' && value !== 'true' && value !== 'false') {
          errors.push(`الحقل '${field}' يجب أن يكون قيمة منطقية.`);
        }

        // فحص الطول الأدنى والأقصى للنصوص
        if (rules.type === 'string' && typeof value === 'string') {
          if (rules.minLength && value.trim().length < rules.minLength) {
            errors.push(`طول الحقل '${field}' يجب ألا يقل عن ${rules.minLength} حروف.`);
          }
          if (rules.maxLength && value.length > rules.maxLength) {
            errors.push(`طول الحقل '${field}' يجب ألا يتجاوز ${rules.maxLength} حرفاً.`);
          }
          // فحص التعبيرات النمطية (Regex)
          if (rules.pattern && !rules.pattern.test(value)) {
            errors.push(`صيغة الحقل '${field}' غير صالحة.`);
          }
        }

        // فحص القائمة المحددة (Enum)
        if (rules.enum && !rules.enum.includes(value)) {
          errors.push(`قيمة الحقل '${field}' غير مقبولة.`);
        }
      }
    }

    if (errors.length > 0) {
      return res.status(400).json({
        success: false,
        error: 'خطأ في التحقق من صحة المدخلات',
        details: errors,
      });
    }

    next();
  };
};

module.exports = validate;
