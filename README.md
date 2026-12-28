# CK Online Center website

https://ckonlinecenter.com का code। Node.js 22, कोई बाहरी package नहीं।

| क्या बदलना है | कहाँ |
|---|---|
| Phone, पता, समय | `lib/site.js` (खुलने का समय `public/app.js` में भी) |
| सेवाएँ और कागज़ | `lib/services.js` |
| भर्ती के sources | `lib/fetcher.js` |
| रंग और design | `public/style.css` |

चलाना: `SETUP_CODE=koi-lamba-code node server.js`, जाँच: `npm test`

**भर्ती:** रोज़ 7:30 बजे CGPSC, SSC और गरियाबंद जिले की site जाँची जाती है। नई सूचना `/admin` में मंज़ूरी के लिए रुकती है। मंज़ूरी के बिना कुछ public नहीं होता।

**Password भूल जाएँ:** server पर नया `SETUP_CODE` डालकर deploy करें, फिर `/admin/setup` खोलें।

**Deploy:** `docker-compose.yml` में `REF` (commit) बदलकर।

इस repo में password, token या customer का data कभी न डालें।
