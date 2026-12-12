import type { GoalItem, HabitItem, RoutineTimeOfDay, TaskItem } from '../types/productivity';

type Language = 'vi' | 'en';
type Localized = Record<Language, string>;
const copy = (vi: string, en: string): Localized => ({ vi, en });

interface RoadmapTemplate {
  id: string;
  categoryId: string;
  color: string;
  title: Localized;
  description: Localized;
  steps: Localized[];
  habits: { title: Localized; timeOfDay: RoutineTimeOfDay; targetDaysPerWeek: number }[];
}

export const personalRoadmaps: RoadmapTemplate[] = [
  {
    id: 'school-study', categoryId: 'study', color: '#8E24AA',
    title: copy('Học tập THPT', 'High school study'),
    description: copy('Theo dõi bài tập, ôn thi và duy trì nhịp học từng tuần.', 'Track assignments, exams and weekly study routines.'),
    steps: [copy('Lập danh sách môn học và nội dung cần ôn', 'List subjects and review topics'), copy('Xếp lịch học theo tuần', 'Plan a weekly study schedule'), copy('Làm đề và ghi lại phần chưa vững', 'Practice and record weak topics'), copy('Tổng kết kết quả học tập', 'Review study progress')],
    habits: [{ title: copy('Ôn bài theo lịch', 'Study according to plan'), timeOfDay: 'anytime', targetDaysPerWeek: 5 }],
  },
  {
    id: 'sport-development', categoryId: 'health', color: '#33B679',
    title: copy('Phát triển thể hình & kỹ thuật', 'Strength and technique development'),
    description: copy('Theo dõi buổi tập, kỹ thuật và tiến bộ cá nhân.', 'Track workouts, technique and individual progress.'),
    steps: [copy('Chọn giáo án tập luyện phù hợp', 'Choose a suitable training routine'), copy('Ghi tạ, reps và RIR từng buổi', 'Record weights, reps and RIR'), copy('Xem lịch sử và đánh giá kỹ thuật', 'Review history and technique'), copy('Đánh giá lộ trình cùng huấn luyện viên', 'Review the plan with a coach')],
    habits: [{ title: copy('Kiểm tra lịch tập và phục hồi', 'Review training and recovery'), timeOfDay: 'anytime', targetDaysPerWeek: 7 }],
  },
  {
    id: 'recovery-routine', categoryId: 'health', color: '#0D9488',
    title: copy('Phục hồi & sinh hoạt', 'Recovery and wellbeing'),
    description: copy('Duy trì giấc ngủ, ăn uống đủ chất và thói quen chăm sóc cá nhân.', 'Maintain sleep, adequate nutrition and personal care routines.'),
    steps: [copy('Chọn khung giờ ngủ và thức phù hợp', 'Choose a consistent sleep and wake schedule'), copy('Ghi nhận giấc ngủ và cảm nhận phục hồi', 'Review sleep and recovery'), copy('Sắp xếp chăm sóc cá nhân hằng ngày', 'Organize daily personal care')],
    habits: [{ title: copy('Chuẩn bị đi ngủ theo lịch', 'Prepare for bed on schedule'), timeOfDay: 'evening', targetDaysPerWeek: 7 }, { title: copy('Chăm sóc cá nhân', 'Personal care'), timeOfDay: 'evening', targetDaysPerWeek: 7 }],
  },
  {
    id: 'software-project', categoryId: 'work', color: '#8B5CF6',
    title: copy('Dự án lập trình', 'Software project'),
    description: copy('Phát triển sản phẩm theo các đợt nhỏ có thể kiểm thử.', 'Develop a product in small, testable increments.'),
    steps: [copy('Xác định tính năng ưu tiên', 'Identify priority features'), copy('Triển khai một thay đổi nhỏ', 'Implement a small change'), copy('Kiểm thử và kiểm tra giao diện mobile', 'Test and check the mobile layout'), copy('Ghi lại kết quả và kế hoạch tiếp theo', 'Record results and the next milestone')],
    habits: [{ title: copy('Xem lại tiến độ dự án', 'Review project progress'), timeOfDay: 'anytime', targetDaysPerWeek: 3 }],
  },
  {
    id: 'higher-education', categoryId: 'study', color: '#3F51B5',
    title: copy('Chuẩn bị đại học & thi năng khiếu', 'University and aptitude preparation'),
    description: copy('Chuẩn bị hồ sơ, nguyện vọng, ôn thi và kỹ năng chuyên ngành.', 'Prepare applications, academic study and relevant skills.'),
    steps: [copy('Lập danh sách trường và ngành dự định', 'List intended universities and programs'), copy('Kiểm tra đề án tuyển sinh chính thức', 'Check official admissions information'), copy('Lập kế hoạch ôn văn hóa và năng khiếu', 'Plan academic and aptitude preparation'), copy('Chuẩn bị hồ sơ và các mốc đăng ký', 'Prepare documents and application deadlines')],
    habits: [],
  },
];

function normalizeTitle(title: string) {
  return title.normalize('NFC').trim().toLocaleLowerCase();
}

export function roadmapAlreadyCreated(goals: readonly GoalItem[], template: RoadmapTemplate) {
  return goals.some(goal => goal.templateId === template.id || Object.values(template.title).some(title => normalizeTitle(title) === normalizeTitle(goal.title)));
}

export function missingRoadmapHabits(habits: readonly HabitItem[], template: RoadmapTemplate) {
  return template.habits.filter(habit => !habits.some(existing =>
    Object.values(habit.title).some(title => normalizeTitle(title) === normalizeTitle(existing.title))));
}

export function orderedGoalTasks(tasks: readonly TaskItem[], goalId: string) {
  return tasks.filter(task => task.goalId === goalId).sort((a, b) =>
    (a.roadmapStep ?? Number.MAX_SAFE_INTEGER) - (b.roadmapStep ?? Number.MAX_SAFE_INTEGER) || a.createdAt - b.createdAt);
}
