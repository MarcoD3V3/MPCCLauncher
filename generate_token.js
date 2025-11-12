const crypto = require('crypto');

// Generar token único de 64 caracteres hexadecimales
function generateToken() {
    return crypto.randomBytes(32).toString('hex').toUpperCase();
}

// Generar un token
const token = generateToken();
console.log('\n========================================');
console.log('TOKEN ÚNICO GENERADO:');
console.log('========================================');
console.log(token);
console.log('========================================\n');
console.log('Este token puede ser usado UNA SOLA VEZ en la aplicación.');
console.log('Cópialo y úsalo en el modal de validación de token.\n');

