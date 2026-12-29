'use strict';
// छत्तीसगढ़ के 33 जिले, संभाग के हिसाब से
const divisions = [
  ['रायपुर संभाग', ['रायपुर', 'गरियाबंद', 'महासमुंद', 'धमतरी', 'बलौदाबाजार-भाटापारा']],
  ['दुर्ग संभाग', ['दुर्ग', 'बालोद', 'बेमेतरा', 'राजनांदगांव', 'कबीरधाम', 'मोहला-मानपुर-अंबागढ़ चौकी', 'खैरागढ़-छुईखदान-गंडई']],
  ['बिलासपुर संभाग', ['बिलासपुर', 'कोरबा', 'रायगढ़', 'मुंगेली', 'जांजगीर-चांपा', 'सक्ती', 'सारंगढ़-बिलाईगढ़', 'गौरेला-पेंड्रा-मरवाही']],
  ['सरगुजा संभाग', ['सरगुजा', 'सूरजपुर', 'बलरामपुर-रामानुजगंज', 'जशपुर', 'कोरिया', 'मनेंद्रगढ़-चिरमिरी-भरतपुर']],
  ['बस्तर संभाग', ['बस्तर', 'कोंडागांव', 'नारायणपुर', 'कांकेर', 'दंतेवाड़ा', 'बीजापुर', 'सुकमा']],
];
// जिले का web पता: slug, English नाम, official site. बीच की 3-4 sites कभी-कभी हमारे server को जवाब नहीं देतीं।
const SITE = {
  'रायपुर': ['raipur', 'Raipur', 'raipur.gov.in'], 'गरियाबंद': ['gariaband', 'Gariaband', 'gariaband.gov.in'], 'महासमुंद': ['mahasamund', 'Mahasamund', 'mahasamund.gov.in'], 'धमतरी': ['dhamtari', 'Dhamtari', 'dhamtari.gov.in'], 'बलौदाबाजार-भाटापारा': ['balodabazar', 'Baloda Bazar', 'balodabazar.gov.in'],
  'दुर्ग': ['durg', 'Durg', 'durg.gov.in'], 'बालोद': ['balod', 'Balod', 'balod.gov.in'], 'बेमेतरा': ['bemetara', 'Bemetara', 'bemetara.gov.in'], 'राजनांदगांव': ['rajnandgaon', 'Rajnandgaon', 'rajnandgaon.gov.in'], 'कबीरधाम': ['kabirdham', 'Kabirdham (Kawardha)', 'kawardha.gov.in'], 'मोहला-मानपुर-अंबागढ़ चौकी': ['mohla-manpur', 'Mohla-Manpur', 'mohla-manpur-ambagarhchowki.cg.gov.in'], 'खैरागढ़-छुईखदान-गंडई': ['khairagarh', 'Khairagarh', 's351ef186e18dc00c2d31982567235c559.s3waas.gov.in'],
  'बिलासपुर': ['bilaspur', 'Bilaspur', 'bilaspur.gov.in'], 'कोरबा': ['korba', 'Korba', 'korba.gov.in'], 'रायगढ़': ['raigarh', 'Raigarh', 'raigarh.gov.in'], 'मुंगेली': ['mungeli', 'Mungeli', 'mungeli.gov.in'], 'जांजगीर-चांपा': ['janjgir-champa', 'Janjgir-Champa', 'janjgir-champa.gov.in'], 'सक्ती': ['sakti', 'Sakti', 'sakti.cg.gov.in'], 'सारंगढ़-बिलाईगढ़': ['sarangarh', 'Sarangarh-Bilaigarh', 'sarangarh-bilaigarh.cg.gov.in'], 'गौरेला-पेंड्रा-मरवाही': ['gpm', 'Gaurela-Pendra-Marwahi', 'gaurela-pendra-marwahi.cg.gov.in'],
  'सरगुजा': ['surguja', 'Surguja (Ambikapur)', 'surguja.gov.in'], 'सूरजपुर': ['surajpur', 'Surajpur', 'surajpur.gov.in'], 'बलरामपुर-रामानुजगंज': ['balrampur', 'Balrampur', 'balrampur.gov.in'], 'जशपुर': ['jashpur', 'Jashpur', 'jashpur.nic.in'], 'कोरिया': ['korea', 'Koriya', 'korea.gov.in'], 'मनेंद्रगढ़-चिरमिरी-भरतपुर': ['mcb', 'Manendragarh', 'manendragarh-chirmiri-bharatpur.cg.gov.in'],
  'बस्तर': ['bastar', 'Bastar (Jagdalpur)', 'bastar.gov.in'], 'कोंडागांव': ['kondagaon', 'Kondagaon', 'kondagaon.gov.in'], 'नारायणपुर': ['narayanpur', 'Narayanpur', 'narayanpur.gov.in'], 'कांकेर': ['kanker', 'Kanker', 'kanker.gov.in'], 'दंतेवाड़ा': ['dantewada', 'Dantewada', 'dantewada.nic.in'], 'बीजापुर': ['bijapur', 'Bijapur', 'bijapur.gov.in'], 'सुकमा': ['sukma', 'Sukma', 'sukma.gov.in'],
};
const bySlug = Object.fromEntries(Object.entries(SITE).map(([n, [s, en]]) => [s, { name: n, slug: s, en }])), slugOf = n => SITE[n]?.[0] || '';
module.exports = { SITE, bySlug, slugOf, divisions, all: divisions.flatMap(d => d[1]), OTHER: 'छत्तीसगढ़ के बाहर' };
