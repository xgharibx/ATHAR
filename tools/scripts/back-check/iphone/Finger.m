#import "Finger.h"
#import <objc/message.h>

// XCTest makes every touch out of these two. They are not in its headers: found
// by name, and told apart from a test that fails when a new Xcode has others.
@protocol AtharTouchPath <NSObject>
- (id)initForTouchAtPoint:(CGPoint)point offset:(double)offset;
- (void)moveToPoint:(CGPoint)point atOffset:(double)offset;
- (void)liftUpAtOffset:(double)offset;
@end
@protocol AtharTouchRecord <NSObject>
- (id)initWithName:(NSString *)name interfaceOrientation:(NSInteger)orientation;
- (void)addPointerEventPath:(id)path;
- (BOOL)synthesizeWithError:(NSError **)error;
@end

@implementation Finger

+ (NSString *)flickFrom:(CGPoint)from to:(CGPoint)to seconds:(double)seconds {
    Class Path = NSClassFromString(@"XCPointerEventPath");
    Class Record = NSClassFromString(@"XCSynthesizedEventRecord");
    if (!Path || !Record) return @"this Xcode makes its touches out of something else";

    id<AtharTouchPath> path = [(id<AtharTouchPath>)[Path alloc] initForTouchAtPoint:from offset:0];
    // Measured on GitHub's simulators: with this rest at the edge 18 of 20 went through. Without it none did (iOS sees
    // the touch only once it has left the edge), and with a longer, slower start one of 16 (it is then a touch of the page).
    const double rest = 0.04;
    const int steps = MAX(6, (int)(seconds / 0.012));
    for (int i = 1; i <= steps; i++) {
        const double part = (double)i / steps;
        [path moveToPoint:CGPointMake(from.x + (to.x - from.x) * part, from.y + (to.y - from.y) * part) atOffset:rest + seconds * part];
    }
    [path liftUpAtOffset:rest + seconds + 0.001];

    // 1: held upright.
    id<AtharTouchRecord> record = [(id<AtharTouchRecord>)[Record alloc] initWithName:@"Swipe back" interfaceOrientation:1];
    [record addPointerEventPath:path];

    if ([(NSObject *)record respondsToSelector:@selector(synthesizeWithError:)]) {
        NSError *error = nil;
        return [record synthesizeWithError:&error] ? nil : (error.description ?: @"the finger did not move");
    }
    SEL shared = NSSelectorFromString(@"sharedDevice"), synthesizer = NSSelectorFromString(@"eventSynthesizer"), play = NSSelectorFromString(@"synthesizeEvent:completion:");
    Class Device = NSClassFromString(@"XCUIDevice");
    NSObject *device = Device ? ((id (*)(Class, SEL))objc_msgSend)(Device, shared) : nil;
    if (![device respondsToSelector:synthesizer]) return @"nothing plays the touches";
    id player = ((id (*)(id, SEL))objc_msgSend)(device, synthesizer);
    __block BOOL done = NO;
    __block NSString *trouble = nil;
    ((void (*)(id, SEL, id, id))objc_msgSend)(player, play, record, ^(BOOL played, NSError *error) {
        if (!played) trouble = error.description ?: @"the finger did not move";
        done = YES;
    });
    NSDate *end = [NSDate dateWithTimeIntervalSinceNow:15];
    while (!done && end.timeIntervalSinceNow > 0) [NSRunLoop.currentRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.05]];
    return done ? trouble : @"the touches were never answered";
}

@end
