export const guides = {
  timing: {
    title: 'Các mốc thời gian cần nhớ',
    text: 'Theo giờ Việt Nam, đăng ký và hủy đăng ký thông thường kết thúc trước 00:00 ngày liền trước ngày bắt đầu. Điểm danh theo giờ của từng phiên. Hệ thống tự chốt lúc 00:00 ngày thứ hai sau ngày kết thúc nếu hoạt động còn chờ chốt.\n\nKhi kê khai bên ngoài, ngày tham gia không được ở tương lai.',
  },
  register: {
    title: 'Đăng ký hoạt động thế nào?',
    text: 'Đăng nhập bằng tài khoản sinh viên, vào Khám phá hoạt động và mở hoạt động phù hợp với khoa, khóa học của bạn. Chọn “Đăng ký ngay” rồi “Xác nhận đăng ký”.\n\nHoạt động phải còn chỗ. Bạn không thể đăng ký hai lần hoặc vừa phụ trách nhiệm vụ vừa đăng ký tham gia cùng hoạt động.',
  },
  deadline: {
    title: 'Hạn đăng ký là khi nào?',
    text: 'Bạn cần đăng ký chậm nhất 2 ngày trước ngày bắt đầu. Ví dụ, nếu hoạt động bắt đầu ngày 20/03 thì bạn có thể đăng ký đến hết 23:59 ngày 18/03 theo giờ Việt Nam.\n\nGửi ngày bắt đầu theo dạng ngày/tháng/năm để mình tính hạn cụ thể.',
  },
  cancel: {
    title: 'Làm sao để hủy đăng ký?',
    text: 'Vào Khám phá hoạt động → Đã đăng ký, mở hoạt động và chọn “Hủy đăng ký” → “Xác nhận hủy”. Bạn cần hủy trước khi hết hạn đăng ký, khi hoạt động còn mở đăng ký và chưa có lượt điểm danh.',
  },
  attendance: {
    title: 'Điểm danh bằng cách nào?',
    text: 'Vào hoạt động đã đăng ký khi phiên điểm danh đang mở. Chọn “Mở trình điểm danh”, cho phép truy cập vị trí và camera, xác thực GPS và khuôn mặt rồi xác nhận. Chờ thông báo đã lưu kết quả.\n\nNếu có cả phiên vào và ra, hãy theo dõi từng khung giờ. Nếu mã QR hết hạn, hãy quét mã mới.',
  },
  absence: {
    title: 'Vắng 3 lần có bị khóa đăng ký không?',
    text: 'Bạn vẫn có thể đăng ký. Hệ thống cảnh báo nếu cả 3 hoạt động đã đăng ký gần nhất có kết quả đều ghi nhận vắng. Hoạt động chưa chốt không tính vào 3 lần này. Khi có ít nhất một lần hoàn thành trong 3 kết quả gần nhất, cảnh báo sẽ hết.',
  },
  points: {
    title: 'Điểm hoạt động được tính thế nào?',
    text: 'Xem mục Điểm tích lũy trong Tổng quan. Điểm gồm điểm hoạt động trong trường đã hoàn thành và điểm kê khai bên ngoài đã duyệt.\n\nVới hoạt động trong trường, khi chốt cần có ít nhất một lượt Check-in hoặc Check-out hợp lệ để được tính hoàn thành. Chỉ đăng ký mà không có lượt hợp lệ sẽ bị tính vắng.',
  },
  internalScore: {
    title: 'Điểm trong trường',
    text: 'Bạn nhận mức điểm ghi trên hoạt động khi được chốt hoàn thành. Bạn không tự chọn số điểm. Hãy mở chi tiết hoạt động để xem mục “Điểm hoạt động”.\n\nCần ít nhất một lượt Check-in hoặc Check-out hợp lệ. Chỉ đăng ký thì chưa được cộng điểm.',
  },
  externalScore: {
    title: 'Điểm kê khai bên ngoài',
    text: 'Bạn có thể nhập số nguyên dương vào ô “Điểm đề xuất” khi kê khai hoặc để trống. Điểm thực tế do người duyệt ghi nhận và chỉ được cộng sau khi hồ sơ được duyệt.',
  },
  finalize: {
    title: 'Khi nào hệ thống chốt điểm?',
    text: 'Khi hoạt động ở trạng thái chờ chốt và đủ điều kiện, nhân viên tạo hoạt động có thể chốt trực tiếp. Mốc tự chốt là 00:00 ngày thứ hai sau ngày kết thúc theo giờ Việt Nam. Ví dụ, kết thúc ngày 10/04 thì mốc tự chốt là 00:00 ngày 12/04.',
  },
  evidence: {
    title: 'Kê khai hoạt động bên ngoài để được cộng điểm',
    text: '1. Vào Kê khai hoạt động bên ngoài → Nộp minh chứng.\n2. Nhập tên hoạt động, đơn vị tổ chức, ngày tham gia và mô tả. Ngày tham gia không được ở tương lai. Điểm đề xuất là tùy chọn.\n3. Đính kèm một tệp JPG, JPEG, PNG hoặc PDF tối đa 10 MB rồi chọn “Nộp minh chứng”.\n\nĐiểm chỉ được cộng sau khi hồ sơ được duyệt, theo số điểm người duyệt ghi nhận.',
  },
  file: {
    title: 'Tệp minh chứng cần định dạng gì?',
    text: 'Mỗi hồ sơ kê khai bên ngoài cần một tệp JPG, JPEG, PNG hoặc PDF hợp lệ, tối đa 10 MB. Nếu tải lên thất bại, hãy kiểm tra dung lượng và xuất lại đúng định dạng. Chỉ đổi đuôi tệp sẽ không chuyển đổi nội dung.',
  },
  evidenceStatus: {
    title: 'Đã kê khai nhưng chưa được cộng điểm?',
    text: 'Vào Kê khai hoạt động bên ngoài và kiểm tra trạng thái. Hồ sơ chờ duyệt chưa được cộng điểm. Khi được duyệt, xem số điểm ghi nhận trong hồ sơ. Điểm đề xuất có thể khác điểm được duyệt.\n\nNếu bị từ chối, mở hồ sơ, đọc lý do, bổ sung thông tin hoặc minh chứng rồi gửi lại. Không nộp trùng tên hoạt động, đơn vị và ngày tham gia với hồ sơ đang chờ hoặc đã duyệt.',
  },
  tasks: {
    title: 'Nhận nhiệm vụ và xin gia hạn thế nào?',
    text: 'Mở Nhiệm vụ hoạt động để kiểm tra người phụ trách và hạn hoàn thành. Bạn có thể nhận hoặc từ chối trước khi nhận. Sau khi nhận, nếu cần thêm thời gian, chọn “Xin gia hạn”, nhập hạn mới và lý do. Hạn chỉ thay đổi sau khi người quản lý duyệt.',
  },
  taskTime: {
    title: 'Hạn hoàn thành nhiệm vụ là khi nào?',
    text: 'Với nhiệm vụ mới, Hậu cần có hạn đến hết ngày cách ngày bắt đầu 2 ngày. Chủ tọa và Thành viên có hạn đến hết ngày kết thúc hoạt động. Kiểm tra mục Hạn hoàn thành trong chi tiết nhiệm vụ để biết hạn đã lưu hoặc đã được gia hạn.',
  },
  schedule: {
    title: 'Hai hoạt động phải cách nhau bao lâu?',
    text: 'Khi xếp lịch, hai hoạt động không được chồng lấn. Nếu giờ kết thúc hoạt động trước và giờ bắt đầu hoạt động sau cùng ngày Việt Nam, hai mốc phải cách nhau ít nhất 2 giờ, kể cả khác địa điểm. Ví dụ, hoạt động trước kết thúc lúc 10:00 thì hoạt động sau có thể bắt đầu từ 12:00.',
  },
  review: {
    title: 'Ai duyệt hoạt động?',
    text: 'Nếu hồ sơ có chọn khoa, Trưởng hoặc Phó khoa đó duyệt, kể cả khi chọn thêm khóa học. Hồ sơ toàn trường hoặc theo khóa học không chọn khoa do Trưởng hoặc Phó phòng CTSV duyệt. Khi duyệt thành công, hệ thống tự công bố hoạt động.',
  },
  proposal: {
    title: 'Gửi đề xuất tổ chức hoạt động thế nào?',
    text: 'Mở trang Đề xuất hoạt động, nhập thông tin liên hệ và nội dung đề xuất. Nếu nhập thời gian dự kiến, hãy chọn thời điểm trong tương lai. Đính kèm kế hoạch PDF, XLS hoặc XLSX tối đa 5 MB, xác nhận thông tin và chọn “Gửi đề xuất”. Nếu đã tham gia và muốn được cộng điểm, hãy dùng Kê khai hoạt động bên ngoài.',
  },
};

export type Topic = keyof typeof guides;

export const suggestions: Topic[] = ['register', 'deadline', 'evidence', 'timing'];
const related: Partial<Record<Topic, Topic[]>> = {
  timing: ['deadline', 'taskTime', 'schedule', 'finalize'],
  tasks: ['taskTime', 'attendance'],
  taskTime: ['tasks', 'finalize'],
  register: ['deadline', 'cancel', 'attendance'],
  deadline: ['cancel', 'register'],
  cancel: ['deadline', 'absence'],
  attendance: ['absence', 'finalize'],
  absence: ['attendance', 'points'],
  points: ['internalScore', 'externalScore', 'finalize'],
  internalScore: ['attendance', 'finalize', 'externalScore'],
  externalScore: ['evidence', 'file', 'evidenceStatus'],
  evidence: ['file', 'evidenceStatus'],
  file: ['evidence', 'evidenceStatus'],
  evidenceStatus: ['evidence', 'points'],
  review: ['schedule', 'proposal'],
};

export type Reply = { topic?: Topic; text: string; next: Topic[] };

function deadlineFor(match: RegExpMatchArray) {
  const [, day, month, year] = match.map(Number);
  const start = new Date(Date.UTC(year, month - 1, day));
  if (start.getUTCFullYear() !== year || start.getUTCMonth() !== month - 1 || start.getUTCDate() !== day) {
    return 'Ngày này không hợp lệ. Bạn kiểm tra lại ngày bắt đầu theo dạng ngày/tháng/năm nhé.';
  }
  const format = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
  const beginning = format.format(start);
  start.setUTCDate(day - 1);
  const cutoff = format.format(start);
  start.setUTCDate(start.getUTCDate() - 1);
  return `Nếu hoạt động bắt đầu ngày ${beginning}, ngày cuối để đăng ký hoặc hủy là ${format.format(start)}. Hãy hoàn tất trước 00:00 ngày ${cutoff} theo giờ Việt Nam.`;
}

export function guide(topic: Topic): Reply {
  return { topic, text: guides[topic].text, next: related[topic] ?? suggestions };
}

export function answer(question: string, previous?: Topic): Reply {
  const q = question.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd')
    .replace(/(\d+)\s*d\b/g, '$1 diem').replace(/[^a-z0-9]+/g, ' ').trim()
    .replace(/\b(dk|dang ki|dki|dky)\b/g, 'dang ky').replace(/\bhd\b/g, 'hoat dong')
    .replace(/\b(ko|khongg|khg|k|hong)\b/g, 'khong').replace(/\b(dc|d c)\b/g, 'duoc');
  const date = question.match(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{4})\b/);
  const registration = /\b(dang ky|ghi danh|tham gia hoat dong|han chot)\b/.test(q);
  const external = /\b(ke khai|khai bao|minh chung|ben ngoai|ngoai truong|ngoai he thong|diem de xuat)\b/.test(q);
  const lastExternal = previous === 'evidence' || previous === 'file' || previous === 'evidenceStatus' || previous === 'externalScore';
  if (/\b(mon hoc|hoc phan|hoc phi|lich thi|hoc bong|ky tuc xa|xin viec|tai khoan ngan hang|diem thi|diem trung binh|gpa)\b/.test(q)) {
    return { text: 'Chủ đề này nằm ngoài phạm vi hệ thống quản lý hoạt động cộng đồng. Bạn có thể hỏi về đăng ký hoạt động, điểm danh hoặc kê khai điểm.', next: suggestions };
  }
  if (/\b(diem cua (toi|minh|em)|(toi|minh|em) (dang |da )?(co|duoc|tich luy) (bao nhieu|may) diem( roi| vay| a)?$|diem hien tai)\b/.test(q)) {
    return { text: 'Mình không xem được dữ liệu cá nhân. Bạn đăng nhập và mở Tổng quan → Điểm tích lũy để xem điểm của mình.', next: ['points', 'evidenceStatus'] };
  }
  if (/\b(nhiem vu|gia han|chuyen giao|phan cong lai|hau can|chu toa)\b/.test(q)) {
    return guide(!q.includes('gia han') && /\b(han|bao lau|khi nao|muon nhat)\b/.test(q) ? 'taskTime' : 'tasks');
  }
  if (/\b(trung lich|cach nhau|xep lich|chong cheo)\b/.test(q)) return guide('schedule');
  if (/\b(hoat dong (da |bi )?huy|huy hoat dong)\b/.test(q) && q.includes('diem')) {
    return { ...guide('points'), text: 'Hoạt động bị hủy không được tính vào điểm tích lũy. Chỉ hoạt động đã chốt và có kết quả tham gia hoàn thành mới được cộng điểm trong trường.' };
  }
  if (/\b(di tre|den tre|den muon|ve som|quen (diem danh|check ?in|check ?out)|chi (co )?check ?(in|out)|lo phien)\b/.test(q)) {
    return { ...guide('attendance'), text: 'Khi chốt, chỉ cần có ít nhất một lượt Check-in hoặc Check-out hợp lệ để được tính hoàn thành. Nếu lỡ một phiên, hãy kiểm tra xem còn phiên nào mở để điểm danh. Nếu không có lượt hợp lệ, bạn sẽ bị tính vắng và không được cộng điểm.' };
  }
  if (/\b(vang|bo lo|khong tham gia|khong (di|den|diem danh)|bo diem danh|canh bao|bung hoat dong)\b/.test(q)) {
    return { ...guide('absence'), text: 'Nếu đã đăng ký nhưng không có lượt điểm danh hợp lệ khi chốt, bạn bị tính vắng và không được cộng điểm.\n\n' + guides.absence.text };
  }
  if (/\b(de xuat (to chuc|hoat dong)|gui de xuat|tep ke hoach)\b/.test(q)) return guide('proposal');
  const scoreContext = previous === 'points' || previous === 'internalScore' || previous === 'externalScore';
  const internal = /\b(trong truong|noi bo|tren he thong|truong to chuc)\b/.test(q);
  const score = /\b(\d+|muoi|may|bao nhieu) diem(?! danh)\b|\b(diem de xuat|muc diem|diem toi da|toi da duoc cong|tu chon diem|diem trong truong|diem ke khai|diem la bao nhieu)\b/.test(q);
  if (external || (!internal && lastExternal && (score || /\b(tep|file|anh|dinh dang|tu choi|chua duyet|nop lai|chua co diem|bao nhieu mb|duyet|bao lau|han nop|nop o dau|gui lai|bi tra|bi trung)\b/.test(q)))) {
    if (/\b(han nop|bao lau|may ngay|bao gio duyet|khi nao duyet)\b/.test(q)) {
      return { ...guide('evidenceStatus'), text: 'Mình chưa có quy định xác nhận hạn nộp hay thời gian duyệt cố định cho kê khai bên ngoài. Ngày tham gia không được ở tương lai. Bạn có thể theo dõi trạng thái trong Kê khai hoạt động bên ngoài.' };
    }
    if (/\b(tu choi|nop lai|gui lai|chua|trung|cho duyet|bi tra|sua|rut|bao lau)\b/.test(q)) return guide('evidenceStatus');
    if (/\b(tep|file|pdf|jpg|png|mb|dung luong|dinh dang|hinh anh|anh chup)\b/.test(q)) return guide('file');
    if (score || (scoreContext && /^(con )?(o )?(ben ngoai|ngoai truong|ngoai he thong)( thi sao)?$/.test(q))) return guide('externalScore');
    return guide('evidence');
  }
  if (/\b(duyet hoat dong|xet duyet|ai duyet|cong bo)\b/.test(q)) return guide('review');
  if (/\b(chot diem|chot ket qua|tu chot)\b/.test(q)) return guide('finalize');
  if (/\b(diem danh|check in|check out|checkin|checkout|gps|qr|khuon mat)\b/.test(q)) {
    return guide(/\b(diem(?! danh)|tinh hoan thanh)\b/.test(q) ? 'points' : 'attendance');
  }
  if (internal && (score || scoreContext || q.includes('diem'))) return guide('internalScore');
  if (score) {
    if (previous === 'internalScore') return guide('internalScore');
    const amount = q.match(/\b([1-9]\d{0,8}) diem\b/)?.[1];
    const example = amount && !/\d[.,/-]\d|-\s*\d/.test(question)
      ? `Bạn có thể nhận ${amount} điểm nếu hoạt động trong trường ghi ${amount} điểm và bạn được chốt hoàn thành. Với hoạt động bên ngoài, bạn có thể đề xuất ${amount} điểm nhưng số điểm được cộng còn tùy kết quả duyệt.`
      : 'Trong trường, bạn nhận mức điểm ghi trên từng hoạt động khi hoàn thành. Khi kê khai bên ngoài, bạn được đề xuất điểm và nhận số điểm đã được duyệt.';
    return { ...guide('points'), text: example + '\n\nBạn muốn hỏi về hoạt động trong trường hay kê khai bên ngoài?' };
  }
  if (/\b(tinh diem|cong diem|cong them diem|tich luy|xem diem|diem hoat dong|tong diem|duoc diem|diem cong)\b/.test(q)) return guide('points');
  const lastRegistration = previous === 'register' || previous === 'deadline' || previous === 'cancel';
  if (date && (registration || /\b(bat dau|hoat dong)\b/.test(q) || (lastRegistration && /^\d+ \d+ \d+$/.test(q)))) {
    return { ...guide('deadline'), text: deadlineFor(date) };
  }
  if ((registration || lastRegistration || q.includes('tham gia')) && /\b(huy|rut|bo dang ky)\b/.test(q)) return guide('cancel');
  if ((registration || lastRegistration) && /\b((ngay )?mai|hom nay)\b/.test(q) && /\b(dien ra|bat dau|to chuc)\b/.test(q)) {
    return { ...guide('deadline'), text: 'Nếu hoạt động bắt đầu hôm nay hoặc ngày mai thì đã hết hạn đăng ký thông thường. Bạn cần đăng ký chậm nhất vào cuối ngày cách ngày bắt đầu 2 ngày, theo giờ Việt Nam.' };
  }
  if (registration && /\b(dang ky (tre|muon)|qua han|het han)\b/.test(q)) {
    return { ...guide('deadline'), text: 'Theo quy định chung, sau hạn bạn không thể đăng ký thêm. Bản phát triển có thể cho phép đăng ký muộn để thử điểm danh khi hoạt động chưa kết thúc và vẫn còn chỗ. Ngoại lệ này không kéo dài hạn hủy đăng ký.' };
  }
  if ((registration || lastRegistration || /hoat dong/.test(q)) && /\b(han|bao gio|bao lau|khi nao|may ngay|truoc|tre|muon|thoi gian)\b/.test(q.replace(/\b(toi|minh|em) muon /g, ' '))) return guide('deadline');
  if (registration || /\b(het cho|het suat|cach tham gia)\b/.test(q)) return guide('register');
  if (/\b(quy dinh thoi gian|moc thoi gian|quy dinh ve thoi gian|cac thoi han)\b/.test(q)) return guide('timing');
  if (/^(xin chao|chao|hello|hi|tro giup|ban giup gi duoc|cam on)( ban)?$/.test(q)) {
    return { text: 'Mình có thể hướng dẫn bạn đăng ký, điểm danh, kê khai minh chứng, nhận nhiệm vụ và tra cứu quy định thời gian. Bạn muốn tìm hiểu bước nào?', next: suggestions };
  }
  return { text: 'Mình chỉ hướng dẫn quy trình và quy định của hệ thống ACM UTE. Mình chưa tìm thấy hướng dẫn phù hợp. Bạn có thể hỏi cụ thể hơn hoặc chọn một chủ đề bên dưới.', next: suggestions };
}
